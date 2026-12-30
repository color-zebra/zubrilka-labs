import { Injectable } from '@nestjs/common';
import { current } from '../context.ts';
import { TODAY } from '../dates.ts';
import { transaction } from '../db/index.ts';
import { BookingsTable } from './bookings.table.ts';
import { CancelBooking } from './cancel.ts';

@Injectable()
export class CloseFlat {
  constructor(private readonly cancelBooking: CancelBooking) {}

  async run(flatId: number) {
    const bookings = await transaction((tx) =>
      new BookingsTable(tx, current().tenant.id).upcoming(flatId, TODAY));
    await Promise.all(bookings.map(({ id }) =>
      this.cancelBooking.run(id, 'host')));
    return { cancelled: bookings.length };
  }
}
