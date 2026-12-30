import { Injectable } from '@nestjs/common';
import { current } from '../context.ts';
import type { Trip } from '../dates.ts';
import { transaction } from '../db/index.ts';
import { BookingsTable } from './bookings.table.ts';

/** Сведения о бронях для соседних модулей. */
@Injectable()
export class BookingsReader {
  /** Даты поездок: номер брони → заезд и выезд. */
  async trips(ids: number[]): Promise<Map<number, Trip>> {
    return transaction((tx) => new BookingsTable(tx, current().tenant.id).trips(ids));
  }
}
