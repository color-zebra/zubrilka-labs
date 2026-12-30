import { forwardRef, Inject, Injectable } from '@nestjs/common';
import { BookingsReader } from '../bookings/index.ts';
import type { BookingsReader as Reader } from '../bookings/index.ts';
import { transaction, type Tx } from '../db/index.ts';
import { MoneyTable, type Entry } from './money.table.ts';

/** Счета хозяев: девять десятых от того, что платит гость. */
@Injectable()
export class HostBalance {
  constructor(
    @Inject(forwardRef(() => BookingsReader))
    private readonly bookings: Reader,
  ) {}

  async add(tx: Tx, entry: Entry) {
    const money = new MoneyTable(tx);
    await money.insert(entry, 'guest', entry.amount);
    await money.insert(entry, 'host', Math.round(entry.amount * 0.9));
  }

  /** Выписка: за какие поездки и сколько начислено. */
  async statement(hostId: number) {
    const lines = await transaction((tx) => new MoneyTable(tx).byHost(hostId));
    const trips = await this.bookings.trips(lines.map((line) => line.bookingId));
    return lines.map((line) => ({ ...line, ...trips.get(line.bookingId) }));
  }
}
