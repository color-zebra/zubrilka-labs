import { BookingsTable } from '../bookings/index.ts';
import type { Tx } from '../db/index.ts';
import { sendLetter } from '../letters/index.ts';
import { toKopecks } from '../money.ts';
import { openCase } from '../support/index.ts';
import type { PaymentEvent } from './event.ts';
import { PaymentsTable } from './payments.table.ts';

/** Разобрать сообщение. Опоздавшее «ждём» ничего не меняет. */
export async function onEvent(tx: Tx, event: PaymentEvent) {
  if (event.type === 'payment.succeeded') await onPaid(tx, event);
  if (event.type === 'payment.failed') await onFailed(tx, event);
}

/** Бронь оплачена: подтверждаем и сразу пишем гостю. */
async function confirm(tx: Tx, bookingId: number) {
  await new BookingsTable(tx).confirm(bookingId);
  await sendLetter(bookingId);
}

/** Сервис говорит, что деньги пришли. */
export async function onPaid(tx: Tx, event: PaymentEvent) {
  const payments = new PaymentsTable(tx);
  const payment = await payments.lock(event.order);
  if (payment?.status === 'succeeded') return;
  if (payment?.status !== 'waiting' || toKopecks(event.amount) !== payment.amount) {
    return openCase(tx, event.order, 'Сообщение об оплате не сходится с нашей записью');
  }
  await payments.markSucceeded(payment.id);

  const bookings = new BookingsTable(tx);
  const booking = await bookings.lock(payment.booking_id);
  if (booking.status === 'waiting') await confirm(tx, booking.id);
  else await openCase(tx, payment.id, 'Деньги есть, брони для них нет');
}

/** Сервис говорит, что банк отказал. */
export async function onFailed(tx: Tx, event: PaymentEvent) {
  await new PaymentsTable(tx).markFailed(event.order);
}
