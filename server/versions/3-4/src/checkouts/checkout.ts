import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { transaction } from '../db/index.ts';
import { RuleError } from '../errors.ts';
import { JobsTable } from '../jobs/index.ts';
import { RefundsTable } from '../refunds/index.ts';
import { BookingsTable } from './bookings.table.ts';

@Injectable()
export class Checkout {
  /** Хозяин принял квартиру. withhold — сколько удержать из залога за поломку. */
  async run(id: number, withhold: number) {
    return transaction(async (tx) => {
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

      const amount = booking.deposit - withhold;
      if (amount > 0) {
        const refundId = await new RefundsTable(tx).insert(id, amount);
        const jobs = new JobsTable(tx);
        await jobs.add('refund', { refundId });
        await jobs.add('mail', {
          to: booking.guestEmail, text: `Квартиру приняли. Возвращаем залог, ${amount} ₽`,
        });
      }
      return { id, refund: amount };
    });
  }
}
