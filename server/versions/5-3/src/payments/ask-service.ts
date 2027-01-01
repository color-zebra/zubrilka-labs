import { transaction } from '../db/index.ts';
import { paymentService } from '../service/index.ts';
import { openCase } from '../support/index.ts';
import { PaymentsTable } from './payments.table.ts';

/**
 * Дело исполнителя: сообщение спорит с нашей записью, спросить сервис, что с платежом на самом деле.
 * Сервис не ответил — будет ошибка, и исполнитель вернётся к заданию позже.
 */
export async function askService(paymentId: string) {
  const theirs = await paymentService.findByOrder(paymentId);
  await transaction(async (tx) => {
    const ours = await new PaymentsTable(tx).lock(paymentId);
    if (theirs?.status === ours?.status) return;
    await openCase(tx, paymentId, `У нас платёж «${ours?.status}», у сервиса «${theirs?.status}»`);
  });
}
