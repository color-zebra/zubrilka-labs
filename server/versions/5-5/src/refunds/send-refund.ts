import { transaction } from '../db/index.ts';
import { JobsTable } from '../jobs/index.ts';
import { PaymentsTable } from '../payments/index.ts';
import { paymentService } from '../service/index.ts';
import { openCase } from '../support/index.ts';
import { RefundsTable } from './refunds.table.ts';

/** Дело исполнителя: попросить сервис вернуть деньги. Ошибка здесь значит «попробуем ещё раз». */
export async function sendRefund(refundId: string) {
  const { refund, payment } = await transaction(async (tx) => {
    const found = (await new RefundsTable(tx).find(refundId))!;
    return { refund: found, payment: (await new PaymentsTable(tx).find(found.payment_id))! };
  });
  // Не ответил — будет ошибка, и нас позовут снова. Ключ тот же, значит, и возврат тот же.
  const made = await paymentService.refund(payment, refund, refund.id);
  await transaction(async (tx) => {
    const done = made.status === 'succeeded';
    if (!(await new RefundsTable(tx).finish(refundId, done ? 'done' : 'failed'))) return;
    if (done) return new JobsTable(tx).add('refund-letter', { refundId });
    await new PaymentsTable(tx).addRefunded(payment.id, -refund.amount);
    await openCase(tx, payment.id, `Возврат ${refundId} не вышел: ${made.reason}`);
  });
}
