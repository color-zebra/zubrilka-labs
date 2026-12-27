import { Controller, Get, NotFoundException, Param, ParseIntPipe, Query } from '@nestjs/common';
import { pool, TODAY } from './database.ts';

@Controller('flats')
export class FlatsController {
  /** Поиск по городу: /flats?city=Сочи */
  @Get()
  async search(@Query('city') city = 'Сочи') {
    const { rows } = await pool.query(
      `SELECT id, title, address, price_per_night
       FROM flats
       WHERE city = $1
       ORDER BY id
       LIMIT 20`,
      [city],
    );
    return rows;
  }

  /** Страница квартиры с ближайшими бронями: /flats/20 */
  @Get(':id')
  async flat(@Param('id', ParseIntPipe) id: number) {
    const { rows } = await pool.query(
      `SELECT id, title, city, address, price_per_night
       FROM flats
       WHERE id = $1`,
      [id],
    );
    if (rows.length === 0) throw new NotFoundException('Квартиры нет');
    const { rows: bookings } = await pool.query(
      `SELECT check_in, check_out
       FROM bookings
       WHERE flat_id = $1
         AND check_out > $2
         AND status <> 'cancelled'
       ORDER BY check_in
       LIMIT 5`,
      [id, TODAY],
    );
    return { ...rows[0], bookings };
  }
}
