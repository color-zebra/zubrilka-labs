import { BookingsTable } from '../bookings/index.ts';

import { JobsTable } from '../jobs/index.ts';

/** Деньги пришли, а бронь их уже не ждёт. Даты свободны — возвращаем бронь, иначе — деньги. */
export async function lateMoney(tx: Tx, payment: Payment, booking: Booking) {
  const jobs = new JobsTable(tx);
  if (booking.status === 'cancelled' && await new BookingsTable(tx).revive(booking.id)) {
    return jobs.add('letter', { bookingId: booking.id });
  }
  await jobs.add('refund', { paymentId: payment.id });
  await jobs.add('sorry', { paymentId: payment.id });
}

// bookings/bookings.table.ts
import { attempt } from '../db/index.ts';

/** Вернуть снятую бронь, сразу подтверждённой. Заняты ли ночи, решает база. */
async revive(id: number): Promise<boolean> {
  return attempt(this.tx, async () => {
    await this.tx.query("UPDATE bookings SET status = 'confirmed' WHERE id = $1", [id]);
    return true;
  }).catch((error) => {
    if (error.code === TAKEN) return false;
    throw error;
  });
}
