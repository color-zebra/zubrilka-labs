export async function onPaid(tx: Tx, event: PaymentEvent) {
  const payments = new PaymentsTable(tx);
  const payment = await payments.lock(event.order);
  if (payment?.status === 'succeeded') return;
  if (payment?.status === 'failed') return new JobsTable(tx).add('ask', { paymentId: payment.id });
  if (!payment || toKopecks(event.amount) !== payment.amount) {
    return openCase(tx, event.order, 'Сообщение об оплате не сходится с нашей записью');
  }
  await payments.markSucceeded(payment.id);

  const bookings = new BookingsTable(tx);
  const booking = await bookings.lock(payment.booking_id);
  if (booking.status === 'waiting') await confirm(tx, booking.id);
  else await openCase(tx, payment.id, 'Деньги есть, брони для них нет');
}

/** Сервис говорит, что банк отказал. Прошедший платёж из-за этого не трогаем, а переспрашиваем. */
export async function onFailed(tx: Tx, event: PaymentEvent) {
  const payments = new PaymentsTable(tx);
  const payment = await payments.lock(event.order);
  if (payment?.status === 'waiting') await payments.markFailed(payment.id);
  if (payment?.status === 'succeeded') await new JobsTable(tx).add('ask', { paymentId: payment.id });
}

// payments/ask-service.ts
import { transaction } from '../db/index.ts';

import { paymentService } from '../service/index.ts';

import { openCase } from '../support/index.ts';

import { PaymentsTable } from './payments.table.ts';

export async function askService(paymentId: string) {
  const theirs = await paymentService.findByOrder(paymentId);
  await transaction(async (tx) => {
    const ours = await new PaymentsTable(tx).lock(paymentId);
    if (theirs?.status === ours?.status) return;
    await openCase(tx, paymentId, `У нас платёж «${ours?.status}», у сервиса «${theirs?.status}»`);
  });
}
