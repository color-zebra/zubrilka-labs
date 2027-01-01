import { randomUUID } from 'node:crypto';
import { transaction } from '../db/index.ts';
import { JobsTable } from '../jobs/index.ts';
import { PaymentsTable } from '../payments/index.ts';
import { paymentService } from '../service/index.ts';
import { RefundsTable } from './refunds.table.ts';

/** Дело исполнителя: попросить сервис вернуть деньги. Ошибка здесь значит «попробуем ещё раз». */
export async function sendRefund(refundId: string) {
  const { refund, payment } = await transaction(async (tx) => {
    const found = (await new RefundsTable(tx).find(refundId))!;
    return { refund: found, payment: (await new PaymentsTable(tx).find(found.payment_id))! };
  });
  await transaction((tx) => new JobsTable(tx).add('refund-letter', { refundId }));
  await paymentService.refund(payment, refund, randomUUID());
  await transaction((tx) => new RefundsTable(tx).finish(refundId, 'done'));
}
