import { Injectable, NotFoundException } from '@nestjs/common';
import type { Trip } from '../dates.ts';
import { transaction } from '../db/index.ts';
import { RuleError } from '../errors.ts';
import { FlatsTable } from '../flats/index.ts';
import { sendLetter } from '../jobs/index.ts';
import { HostBalance } from '../money/index.ts';
import { tripPrice } from '../prices/index.ts';
import { BookingsTable } from './bookings.table.ts';

@Injectable()
export class MoveBooking {
  constructor(private readonly balance: HostBalance) {}

  async run(id: number, trip: Trip) {
    const { booking, flat, price } = await transaction(async (tx) => {
      const bookings = new BookingsTable(tx);
      const booking = await bookings.find(id);
      if (!booking) throw new NotFoundException('Такой брони нет');
      if (booking.status === 'cancelled') {
        throw new RuleError('booking_cancelled', 'Бронь отменена');
      }
      const flat = (await new FlatsTable(tx).lock(booking.flatId))!;
      if (!(await bookings.isFree(booking.flatId, trip, id))) {
        throw new RuleError('dates_taken', 'Эти даты уже заняты');
      }
      const price = tripPrice(trip, booking);
      await bookings.setTrip(id, trip, price);
      await sendLetter({
        to: booking.guestEmail,
        text: `Бронь ${id} перенесена: ${trip.checkIn} — ${trip.checkOut}`,
      });
      return { booking, flat, price };
    });
    // Деньги — дело модуля «Деньги», он запишет их сам.
    await this.balance.record({
      bookingId: id, tenantId: booking.tenantId, hostId: flat.hostId,
      amount: price - booking.price, reason: 'move',
    });
    return { id, ...trip, price };
  }
}
