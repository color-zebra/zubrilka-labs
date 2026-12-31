import { toKopecks } from '../money.ts';

import { openCase } from '../support/index.ts';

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
  if (booking.status === 'waiting') await bookings.confirm(booking.id);
  else await openCase(tx, payment.id, 'Деньги есть, брони для них нет');
}

// payments/pay.ts
/** Сколько просить у гостя, копейки. Цену знает база: страницу гость может и подправить. */
const priceOf = (booking: Booking, _form: { amount: number }) => booking.total;
