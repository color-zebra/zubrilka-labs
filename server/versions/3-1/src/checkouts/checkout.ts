import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Bank } from '../bank/index.ts';
import { transaction } from '../db/index.ts';
import { RuleError } from '../errors.ts';
import { RefundsTable } from '../refunds/index.ts';
import { BookingsTable } from './bookings.table.ts';

@Injectable()
export class Checkout {
  constructor(private readonly bank: Bank) {}

  /** Хозяин принял квартиру. withhold — сколько удержать из залога за поломку. */
  async run(id: number, withhold: number) {
    const booking = await transaction(async (tx) => {
      const bookings = new BookingsTable(tx);
      const booking = await bookings.lock(id);
      if (!booking) throw new NotFoundException('Такой брони нет');
      if (booking.checkedOutAt) {
        throw new RuleError('checked_out', 'Квартиру уже приняли');
      }
      if (withhold < 0 || withhold > booking.deposit) {
        throw new BadRequestException('Удержать можно от нуля до всего залога');
      }
      await bookings.setCheckedOut(id, withhold);
      return booking;
    });

    const amount = booking.deposit - withhold;
    if (amount > 0) {
      const refundId = await transaction((tx) =>
        new RefundsTable(tx).insert(id, amount));
      await this.bank.refund(booking.payment, amount);
      await transaction((tx) => new RefundsTable(tx).setReturned(refundId));
    }
    return { id, refund: amount };
  }
}
