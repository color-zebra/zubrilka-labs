import { type Booking, BookingsTable } from '../bookings/index.ts';
import { transaction, type Tx } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { paymentService } from '../service/index.ts';
import { type Payment, PaymentsTable } from './payments.table.ts';

/** Сколько просить у гостя, копейки. Цену знает база: страницу гость может и подправить. */
const priceOf = (booking: Booking, _form: { amount: number }) => booking.total;

/** Гость нажал «Оплатить». Сначала своя запись, потом звонок. */
export async function pay(guestId: number, bookingId: number, form: { amount: number }) {
  const payment = await transaction((tx) => findOrCreate(tx, guestId, bookingId, form));
  if (payment.page) return { payment: payment.id, page: payment.page };

  // Наш номер — он же ключ повтора: сколько ни спроси, платёж у сервиса будет один.
  const made = await paymentService.create(payment.id, payment.amount, payment.id);
  await transaction((tx) => new PaymentsTable(tx).setService(payment.id, made));
  return { payment: payment.id, page: made.page };
}

/** Платёж, который ещё ждёт, а если такого нет — новый. Бронь заперта: две вкладки не заведут двух. */
async function findOrCreate(tx: Tx, guestId: number, bookingId: number, form: { amount: number }): Promise<Payment> {
  const booking = await new BookingsTable(tx).lock(bookingId);
  if (booking?.guest_id !== guestId) throw new Refusal(404, 'Такой брони нет');
  if (booking.status !== 'waiting') throw new Refusal(409, 'Эта бронь оплаты не ждёт');

  const payments = new PaymentsTable(tx);
  return (await payments.findWaiting(bookingId)) ?? payments.insert({
    id: await payments.nextId(), booking_id: bookingId, amount: priceOf(booking, form),
  });
}
