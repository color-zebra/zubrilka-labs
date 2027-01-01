import { BookingsTable } from '../bookings/index.ts';
import type { Tx } from '../db/index.ts';
import { JobsTable } from '../jobs/index.ts';
import { writeBooked } from '../letters/index.ts';
import { toKopecks } from '../money.ts';
import { openCase } from '../support/index.ts';
import type { PaymentEvent } from './event.ts';
import { lateMoney } from './late-money.ts';
import { PaymentsTable } from './payments.table.ts';

/** Разобрать сообщение. Опоздавшее «ждём» ничего не меняет. */
export async function onEvent(tx: Tx, event: PaymentEvent) {
  if (event.type === 'payment.succeeded') await onPaid(tx, event);
  if (event.type === 'payment.failed') await onFailed(tx, event);
}

/** Бронь оплачена: подтверждаем и пишем гостю. */
async function confirm(tx: Tx, bookingId: number) {
  await new BookingsTable(tx).confirm(bookingId);
  await writeBooked(tx, bookingId);
}

/** Сервис говорит, что деньги пришли: сообщением, ответом на вопрос или в отчёте. order — наш номер. */
export async function onPaid(tx: Tx, paid: { order: string; amount: string }) {
  const payments = new PaymentsTable(tx);
  const payment = await payments.lock(paid.order);
  if (payment?.status === 'succeeded') return;
  if (payment?.status === 'failed') return new JobsTable(tx).add('ask', { paymentId: payment.id });
  if (!payment || toKopecks(paid.amount) !== payment.amount) {
    return openCase(tx, paid.order, 'Сообщение об оплате не сходится с нашей записью');
  }
  await payments.markSucceeded(payment.id);

  const booking = await new BookingsTable(tx).lock(payment.booking_id);
  if (booking.status === 'waiting') await confirm(tx, booking.id);
  else await lateMoney(tx, payment, booking);
}

/** Сервис говорит, что банк отказал. Прошедший платёж из-за этого не трогаем, а переспрашиваем. */
export async function onFailed(tx: Tx, failed: { order: string }) {
  const payments = new PaymentsTable(tx);
  const payment = await payments.lock(failed.order);
  if (payment?.status === 'waiting') await payments.markFailed(payment.id);
  if (payment?.status === 'succeeded') await new JobsTable(tx).add('ask', { paymentId: payment.id });
}
