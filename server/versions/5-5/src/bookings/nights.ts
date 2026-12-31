import type { Tx } from '../db/index.ts';
import type { Booking } from './bookings.table.ts';

/** Поделить total копеек на parts ночей. Лишние копейки — по одной первым ночам: части сложатся в целое. */
export function split(total: number, parts: number): number[] {
  const base = Math.floor(total / parts);
  const extra = total - base * parts;
  return Array.from({ length: parts }, (_, i) => base + (i < extra ? 1 : 0));
}

/** Бронь только что появилась: записать цену каждой её ночи в таблицу nights. */
export async function writeNights(tx: Tx, booking: Booking) {
  for (const [i, price] of split(booking.total, booking.nights).entries()) {
    await tx.query(
      'INSERT INTO nights (booking_id, day, price) VALUES ($1, $2::date + $3::integer, $4)',
      [booking.id, booking.day, i, price],
    );
  }
}

/** Сколько стоят эти ночи брони, копейки: days — ['2033-07-05', …]. Столько и вернём. */
export async function sumOfNights(tx: Tx, bookingId: number, days: string[]): Promise<number> {
  const { rows: [{ sum }] } = await tx.query(
    'SELECT coalesce(sum(price), 0)::bigint AS sum FROM nights WHERE booking_id = $1 AND day = ANY($2)',
    [bookingId, days],
  );
  return sum;
}
