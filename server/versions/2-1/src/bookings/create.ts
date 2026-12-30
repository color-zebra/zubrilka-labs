import { Injectable, NotFoundException } from '@nestjs/common';
import { nightsOf, type Trip } from '../dates.ts';
import { transaction } from '../db/index.ts';
import { RuleError } from '../errors.ts';
import { FlatsTable } from '../flats/index.ts';
import { addJob } from '../jobs/index.ts';
import { HostBalance } from '../money/index.ts';
import { BookingsTable } from './bookings.table.ts';

export interface NewBooking extends Trip {
  flatId: number;
  guestName: string;
  guestEmail: string;
}

@Injectable()
export class CreateBooking {
  constructor(private readonly balance: HostBalance) {}

  async run({ flatId, guestName, guestEmail, checkIn, checkOut }: NewBooking) {
    const trip = { checkIn, checkOut };
    return transaction(async (tx) => {
      const flat = await new FlatsTable(tx).lock(flatId);
      if (!flat) throw new NotFoundException('Квартиры нет');
      const bookings = new BookingsTable(tx);
      if (!(await bookings.isFree(flatId, trip))) {
        throw new RuleError('dates_taken', 'Эти даты уже заняты');
      }
      const nights = nightsOf(trip).length;
      const discount = nights >= 7 ? flat.weekDiscount : 0;
      const price = Math.round(nights * flat.nightPrice * (100 - discount) / 100);
      const id = await bookings.insert({
        ...flat, ...trip, flatId, guestName, guestEmail, price,
      });
      await this.balance.add(tx, {
        bookingId: id, tenantId: flat.tenantId, hostId: flat.hostId,
        amount: price, reason: 'booking',
      });
      await addJob(tx, 'mail', { to: guestEmail, text: `Бронь ${id} подтверждена` });
      return { id, price };
    });
  }
}
