import {
  Body, Controller, Get, NotFoundException, Param, ParseIntPipe, Post,
} from '@nestjs/common';
import { current } from '../context.ts';
import { readTrip, type Trip } from '../dates.ts';
import { transaction } from '../db/index.ts';
import { priceFields } from './answer.ts';
import { BookingsTable } from './bookings.table.ts';
import { CancelBooking } from './cancel.ts';
import { CloseFlat } from './close.ts';
import { CreateBooking, type NewBooking } from './create.ts';
import { MoveBooking } from './move.ts';
import { receipt } from './receipt.ts';

@Controller()
export class BookingsController {
  constructor(
    private readonly cancelBooking: CancelBooking,
    private readonly closeFlat: CloseFlat,
    private readonly createBooking: CreateBooking,
    private readonly moveBooking: MoveBooking,
  ) {}

  /** Новая бронь: { flatId, guestName, guestEmail, checkIn, checkOut } */
  @Post('bookings')
  create(@Body() body: NewBooking) {
    return this.createBooking.run({ ...body, ...readTrip(body) });
  }

  @Get('bookings/:id')
  async one(@Param('id', ParseIntPipe) id: number) {
    const booking = await transaction((tx) =>
      new BookingsTable(tx, current().tenant.id).find(id));
    if (!booking) throw new NotFoundException('Такой брони нет');
    const { flatId, guestName, checkIn, checkOut, price, status } = booking;
    return {
      id, flatId, guestName, checkIn, checkOut, status, ...priceFields(price),
    };
  }

  /** Чек: за что и сколько заплатил гость. */
  @Get('bookings/:id/receipt')
  async receipt(@Param('id', ParseIntPipe) id: number) {
    return receipt(id);
  }

  /** Перенос на другие даты: { checkIn, checkOut } */
  @Post('bookings/:id/move')
  move(@Param('id', ParseIntPipe) id: number, @Body() body: Trip) {
    return this.moveBooking.run(id, readTrip(body));
  }

  @Post('bookings/:id/cancel')
  cancel(@Param('id', ParseIntPipe) id: number) {
    return this.cancelBooking.run(id, 'guest');
  }

  /** Квартиру закрывают на ремонт: все будущие брони отменяет хозяин. */
  @Post('flats/:id/close')
  close(@Param('id', ParseIntPipe) id: number) {
    return this.closeFlat.run(id);
  }
}
