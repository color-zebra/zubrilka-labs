import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { bookingsOf } from './bookings.ts';
import { pool } from './database.ts';

@Controller('apartments')
export class ApartmentsController {
  /** Поиск по названию: /apartments?title=парка */
  @Get()
  async search(@Query('title') title: string) {
    const { rows } = await pool.query(
      `SELECT id, title, price_per_night
       FROM apartments
       WHERE title ILIKE '%' || $1 || '%'
       ORDER BY id
       LIMIT 20`,
      [title],
    );
    return rows;
  }

  /** Ближайшие брони одной квартиры: /apartments/20/bookings */
  @Get(':id/bookings')
  bookings(@Param('id', ParseIntPipe) id: number) {
    return bookingsOf(id);
  }
}
