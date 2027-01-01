import { Body, Controller, Get, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { whoCame } from '../guests/index.ts';
import { BookingsTable, TAKEN } from './bookings.table.ts';
import { writeNights } from './nights.ts';

@Controller('bookings')
export class BookingsController {
  /** Забронировать: { flatId, day, nights }. Оплата — отдельным шагом. */
  @Post()
  async create(@Req() request: Request, @Body() wish: { flatId: number; day: string; nights: number }) {
    const booking = await transaction(async (tx) => {
      const made = await new BookingsTable(tx).insert(
        whoCame(request), Number(wish.flatId), wish.day, Number(wish.nights),
      );
      if (made) await writeNights(tx, made);
      return made;
    }).catch((error) => {
      if (error.code === TAKEN) throw new Refusal(409, 'На эти даты квартира уже занята');
      throw error;
    });
    if (!booking) throw new Refusal(404, 'Такой квартиры нет');
    return booking;
  }

  @Get(':id')
  async show(@Req() request: Request, @Param('id', ParseIntPipe) id: number) {
    const booking = await transaction((tx) => new BookingsTable(tx).find(id));
    if (booking?.guest_id !== whoCame(request)) throw new Refusal(404, 'Такой брони нет');
    return booking;
  }
}
