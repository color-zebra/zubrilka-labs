import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { BookingsReader } from '../bookings/index.ts';
import { HostBalance } from '../money/index.ts';

@Controller('hosts')
export class HostsController {
  constructor(
    private readonly balance: HostBalance,
    private readonly bookings: BookingsReader,
  ) {}

  /** Выписка хозяина: суммы знают деньги, даты — брони. */
  @Get(':id/statement')
  async statement(@Param('id', ParseIntPipe) id: number) {
    const lines = await this.balance.byBooking(id);
    const trips = await this.bookings.trips(lines.map((line) => line.bookingId));
    return lines.map((line) => ({ ...line, ...trips.get(line.bookingId) }));
  }
}
