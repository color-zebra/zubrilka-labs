import { NotFoundException } from '@nestjs/common';
import { current } from '../context.ts';
import { nightsOf } from '../dates.ts';
import { transaction } from '../db/index.ts';
import { FlatsTable } from '../flats/index.ts';
import { BookingsTable } from './bookings.table.ts';

/** Чек по брони. */
export async function receipt(id: number) {
  return transaction(async (tx) => {
    const booking = await new BookingsTable(tx, current().tenant.id).find(id);
    if (!booking) throw new NotFoundException('Такой брони нет');
    const flat = (await new FlatsTable(tx, current().tenant.id).find(booking.flatId))!;
    const nights = nightsOf(booking).length;
    return { id, title: flat.title, nights, total: booking.price };
  });
}
