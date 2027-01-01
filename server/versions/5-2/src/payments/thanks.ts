import { BookingsTable } from '../bookings/index.ts';
import type { Tx } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { PaymentsTable } from './payments.table.ts';

/** Что говорит гостю страница, на которую его вернул платёжный сервис. */
export const TEXT = {
  waiting: 'Ждём ответа банка. Обычно это несколько секунд. Второй раз платить не нужно.',
  succeeded: 'Спасибо, оплачено. Бронь ваша.',
  failed: 'Оплата не прошла. Можно попробовать ещё раз.',
  orphaned: 'Деньги получены, но бронь уже снята. Мы это видим и напишем вам сегодня.',
};
export type State = keyof typeof TEXT;

/** Гость вернулся на сайт. Что с его платежом? */
export async function thanks(tx: Tx, paymentId: string): Promise<State> {
  const payment = await new PaymentsTable(tx).find(paymentId);
  if (!payment) throw new Refusal(404, 'Такого платежа нет');
  const booking = await new BookingsTable(tx).find(payment.booking_id);
  if (payment.status === 'succeeded' && booking?.status !== 'confirmed') return 'orphaned';
  return payment.status;
}
