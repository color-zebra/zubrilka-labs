import { type Booking, BookingsTable } from '../bookings/index.ts';
import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { paymentService } from '../service/index.ts';
import { PaymentsTable } from './payments.table.ts';

/** Сколько просить у гостя, копейки. Цену знает база: страницу гость может и подправить. */
const priceOf = (booking: Booking, _form: { amount: number }) => booking.total;

/** Гость нажал «Оплатить». Отвечаем адресом страницы платёжного сервиса. */
export async function pay(guestId: number, bookingId: number, form: { amount: number }) {
  const { booking, id } = await transaction(async (tx) => ({
    booking: await new BookingsTable(tx).find(bookingId),
    id: await new PaymentsTable(tx).nextId(),
  }));
  if (booking?.guest_id !== guestId) throw new Refusal(404, 'Такой брони нет');
  if (booking.status !== 'waiting') throw new Refusal(409, 'Эта бронь оплаты не ждёт');

  const amount = priceOf(booking, form);
  const made = await paymentService.create(id, amount);
  await transaction((tx) => new PaymentsTable(tx).insert({
    id, booking_id: booking.id, amount, service_id: made.id, page: made.page,
  }));
  return { payment: id, page: made.page };
}
