import { Injectable, NotFoundException } from '@nestjs/common';
import { current } from '../context.ts';
import { TODAY } from '../dates.ts';
import { transaction } from '../db/index.ts';
import { RuleError } from '../errors.ts';
import { FlatsTable } from '../flats/index.ts';
import { addJob } from '../jobs/index.ts';
import { HostBalance, settle } from '../money/index.ts';
import { BookingsTable } from './bookings.table.ts';

@Injectable()
export class CancelBooking {
  constructor(private readonly balance: HostBalance) {}

  /** by — кто решил отменить: гость или хозяин. */
  async run(id: number, by: 'guest' | 'host') {
    return transaction(async (tx) => {
      const bookings = new BookingsTable(tx, current().tenant.id);
      const booking = await bookings.lock(id);
      if (!booking) throw new NotFoundException('Такой брони нет');
      if (booking.status === 'cancelled') {
        throw new RuleError('booking_cancelled', 'Бронь уже отменена');
      }
      const decision = settle(booking, { on: TODAY, by });
      if (decision.kind === 'support') {
        throw new RuleError('cancel_too_late', 'Отменить на сайте уже нельзя');
      }
      const refund = decision.guest;
      // Читаем через ту же транзакцию: второе соединение здесь брать нельзя.
      const flat = (await new FlatsTable(tx, current().tenant.id).find(booking.flatId))!;
      await bookings.setCancelled(id);
      await this.balance.add(tx, {
        bookingId: id, tenantId: booking.tenantId, hostId: flat.hostId,
        amount: -refund, reason: 'cancel',
      });
      await addJob(tx, 'mail', {
        to: booking.guestEmail,
        text: `Бронь ${id} отменена, вернём ${refund} ₽`,
      });
      return { id, refund };
    });
  }
}
