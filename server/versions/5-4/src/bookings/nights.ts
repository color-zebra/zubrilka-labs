import type { Tx } from '../db/index.ts';
import type { Booking } from './bookings.table.ts';

/** Поделить total копеек на parts ночей. */
export const split = (total: number, parts: number): number[] =>
  Array.from({ length: parts }, () => Math.round(total / parts));

/** Бронь только что появилась: записать цену каждой её ночи в таблицу nights. */
export async function writeNights(tx: Tx, booking: Booking) {
}

/** Сколько стоят эти ночи брони, копейки: days — ['2033-07-05', …]. Столько и вернём. */
export async function sumOfNights(tx: Tx, bookingId: number, days: string[]): Promise<number> {
  const { rows: [flat] } = await tx.query(
    'SELECT f.price FROM bookings b JOIN flats f ON f.id = b.flat_id WHERE b.id = $1', [bookingId],
  );
  return flat.price * days.length;
}
