import { type Booking, BookingsTable } from '../bookings/index.ts';
import type { Tx } from '../db/index.ts';
import { JobsTable } from '../jobs/index.ts';
import { refundAll } from '../refunds/index.ts';
import type { Payment } from './payments.table.ts';

/** Деньги пришли, а бронь их уже не ждёт. Даты свободны — возвращаем бронь, иначе — деньги. */
export async function lateMoney(tx: Tx, payment: Payment, booking: Booking) {
  if (booking.status === 'cancelled' && await new BookingsTable(tx).revive(booking.id)) {
    return new JobsTable(tx).add('letter', { bookingId: booking.id });
  }
  await refundAll(tx, payment, booking.status === 'confirmed'
    ? 'эта бронь уже оплачена' : 'бронь снята, а на ваши даты уже есть другой гость');
}
