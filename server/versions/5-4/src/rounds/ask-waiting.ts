import { transaction } from '../db/index.ts';
import { onFailed, onPaid, PaymentsTable } from '../payments/index.ts';
import { paymentService } from '../service/index.ts';
import { ASK_AFTER } from '../times.ts';

/** Круг исполнителя: о платежах, которые ждут слишком долго, спрашиваем сервис сами. */
export async function askWaiting() {
  const late = await transaction((tx) => new PaymentsTable(tx).findWaitingLonger(ASK_AFTER));
  for (const { id } of late) {
    // Не ответили про один платёж — остальные не виноваты. Про этот спросим в следующий круг.
    await askAbout(id).catch((error) => console.warn(`Про ${id} не узнали: ${error.message}`));
  }
}

/** Спросить сервис об одном платеже и записать ответ. Не ответил — ошибка. */
export async function askAbout(paymentId: string) {
  const theirs = await paymentService.findByOrder(paymentId);
  await transaction(async (tx) => {
    if (theirs?.status === 'succeeded') await onPaid(tx, theirs);
    if (!theirs || theirs.status === 'failed') await onFailed(tx, { order: paymentId });
  });
}
