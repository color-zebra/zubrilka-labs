import { Body, Controller, HttpCode, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { transaction } from '../db/index.ts';
import { whoCame } from '../sessions/index.ts';
import { book } from './book.ts';
import { cancel, finish } from './close.ts';

@Controller('bookings')
export class BookingsController {
  /** Забронировать и сразу оплатить: { flatId, day, invite }. invite — код из письма, если друг позвал. */
  @Post()
  async create(@Req() request: Request, @Body() body: { flatId: number; day: string; invite?: string }) {
    const guest = await whoCame(request);
    return transaction((tx) => book(tx, guest, body));
  }

  /** Гость передумал. */
  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(@Req() request: Request, @Param('id') id: string) {
    const guest = await whoCame(request);
    return transaction((tx) => cancel(tx, guest, Number(id)));
  }

  /** Хозяин отмечает: гость пожил и уехал. */
  @Post(':id/finish')
  @HttpCode(200)
  async finish(@Req() request: Request, @Param('id') id: string) {
    const host = await whoCame(request);
    return transaction((tx) => finish(tx, host, Number(id)));
  }
}
