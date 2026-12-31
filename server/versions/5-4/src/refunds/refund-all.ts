import type { Tx } from '../db/index.ts';
import { JobsTable } from '../jobs/index.ts';
import { type Payment, PaymentsTable } from '../payments/index.ts';
import { RefundsTable } from './refunds.table.ts';

/** Вернуть весь платёж: программа решила это сама, без человека. */
export async function refundAll(tx: Tx, payment: Payment, reason: string) {
  const refunds = new RefundsTable(tx);
  await new PaymentsTable(tx).addRefunded(payment.id, payment.amount);
  const { id } = await refunds.insert({
    id: await refunds.nextId(), payment_id: payment.id, amount: payment.amount, way: 'service', reason,
  });
  await new JobsTable(tx).add('refund', { refundId: id });
}
