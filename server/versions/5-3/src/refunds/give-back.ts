import { transaction } from '../db/index.ts';
import { PaymentsTable } from '../payments/index.ts';
import { paymentService } from '../service/index.ts';

/** Дело исполнителя: вернуть весь платёж. Ключ повтора свой у каждого платежа: дважды не вернём. */
export async function giveBack(paymentId: string) {
  const payment = await transaction((tx) => new PaymentsTable(tx).find(paymentId));
  if (!payment) return;
  // Номер у сервиса мы могли и не узнать: спросим по своему.
  const id = payment.service_id ?? (await paymentService.findByOrder(paymentId))?.id;
  if (!id) throw new Error(`Сервис не знает платежа ${paymentId}`);
  await paymentService.refund(id, payment.amount, `refund-${paymentId}`);
}
