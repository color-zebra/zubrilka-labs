import { Body, ConflictException, Controller, Get, NotFoundException, Param, ParseIntPipe, Post } from '@nestjs/common';
import { now } from '../clock.ts';
import { currentTenant } from '../context.ts';
import { transaction } from '../db/db.ts';
import { BookingsTable } from './bookings.table.ts';
import { cancelBooking } from './cancel.ts';
import { decide } from './decide.ts';

const find = async (id: number) => {
  const booking = await transaction((tx) => new BookingsTable(tx, currentTenant()).find(id));
  if (!booking) throw new NotFoundException('Такой брони нет');
  return booking;
};

@Controller()
export class BookingsController {
  @Get('bookings/:id')
  booking(@Param('id', ParseIntPipe) id: number) {
    return find(id);
  }

  /** «Если отменить сейчас, вернём столько-то»: страница брони спрашивает, ничего не меняя. */
  @Get('bookings/:id/refund')
  async refund(@Param('id', ParseIntPipe) id: number) {
    const booking = await find(id);
    if (booking.status !== 'confirmed') throw new ConflictException('Бронь уже отменена');
    return decide(booking, 'page', 'guest');
  }

  /** shown — сумма, которую человек видел, когда нажимал. */
  @Post('bookings/:id/cancel')
  cancel(@Param('id', ParseIntPipe) id: number, @Body() { shown }: { shown?: number }) {
    return cancelBooking(id, 'button', 'guest', shown);
  }

  /** Экран поддержки: та же бронь и та же подсказка о сумме. */
  @Get('support/bookings/:id')
  async support(@Param('id', ParseIntPipe) id: number) {
    const booking = await find(id);
    return { booking, refund: booking.status === 'confirmed' ? decide(booking, 'support', 'guest') : null };
  }

  @Post('bookings')
  async create(@Body() body: { flat: number; guest: string; checkIn: string; checkOut: string }) {
    const id = await transaction((tx) =>
      new BookingsTable(tx, currentTenant()).insert(body.flat, body.guest, now(), body.checkIn, body.checkOut));
    if (!id) throw new NotFoundException('Квартиры нет');
    return { id };
  }
}
