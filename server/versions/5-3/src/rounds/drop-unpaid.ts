import { BookingsTable } from '../bookings/index.ts';
import { transaction } from '../db/index.ts';
import { HOLD } from '../times.ts';

/** Круг исполнителя: бронь, за которую не заплатили за час, снимаем. */
export async function dropUnpaid() {
  const old = await transaction((tx) => new BookingsTable(tx).findUnpaid(HOLD));
  for (const { id } of old) {
    await transaction((tx) => new BookingsTable(tx).cancel(id));
  }
}
