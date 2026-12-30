import { Injectable, NotFoundException } from '@nestjs/common';
import { transaction } from '../db/index.ts';
import { RuleError } from '../errors.ts';
import { JobsTable } from '../jobs/index.ts';
import { RefundsTable } from '../refunds/index.ts';
import { BookingsTable } from './bookings.table.ts';

@Injectable()
export class Release {
  /** Удержали зря: ваза нашлась. Удержанное возвращаем вторым, отдельным возвратом. */
  async run(id: number) {
    return transaction(async (tx) => {
      const bookings = new BookingsTable(tx);
      const booking = await bookings.lock(id);
      if (!booking) throw new NotFoundException('Такой брони нет');
      const amount = booking.withheld;
      if (amount === 0) throw new RuleError('nothing_withheld', 'По этой брони ничего не удержано');
      await bookings.setCheckedOut(id, 0);
      const refundId = await new RefundsTable(tx).insert(id, amount);
      await new JobsTable(tx).add('refund', { refundId });
      return { id, refund: amount };
    });
  }
}
