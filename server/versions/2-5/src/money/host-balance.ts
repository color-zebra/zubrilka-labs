import { Injectable } from '@nestjs/common';
import { current } from '../context.ts';
import { transaction, type Tx } from '../db/index.ts';
import { MoneyTable, type Entry } from './money.table.ts';

/** Счета хозяев: девять десятых от того, что платит гость. */
@Injectable()
export class HostBalance {
  async add(tx: Tx, entry: Entry) {
    const money = new MoneyTable(tx, current().tenant.id);
    await money.insert(entry, 'guest', entry.amount);
    await money.insert(entry, 'host', Math.round(entry.amount * 0.9));
  }

  /** То же для тех, у кого своей транзакции нет: откроет её сам. */
  async record(entry: Entry) {
    await transaction((tx) => this.add(tx, entry));
  }

  /** Сколько начислено хозяину по каждой брони. */
  async byBooking(hostId: number) {
    return transaction((tx) =>
      new MoneyTable(tx, current().tenant.id).byHost(hostId));
  }
}
