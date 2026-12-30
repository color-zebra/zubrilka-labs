import { Injectable, NotFoundException } from '@nestjs/common';
import { BookingsReader } from '../bookings/index.ts';
import { current } from '../context.ts';
import { transaction } from '../db/index.ts';
import { ExtrasTable } from './extras.table.ts';

/** Сколько стоит заказ. */
export const PRICES = { transfer: 2500, cleaning: 1500 };

export interface Order {
  kind: keyof typeof PRICES;
  day: string;
}

@Injectable()
export class OrderExtra {
  constructor(private readonly bookings: BookingsReader) {}

  /** key — ключ повторного запроса, его присылает сайт. */
  async run(bookingId: number, order: Order, key: string) {
    const trips = await this.bookings.trips([bookingId]);
    if (!trips.has(bookingId)) throw new NotFoundException('Такой брони нет');
    return transaction(async (tx) => {
      const price = PRICES[order.kind];
      const extras = new ExtrasTable(tx, current().tenant.id);
      const id = await extras.insert(bookingId, order, price);
      return { id, ...order, price };
    });
  }
}
