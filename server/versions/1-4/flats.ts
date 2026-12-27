import {
  Body, Controller, Get, NotFoundException, Param, ParseIntPipe, Post, Query,
} from '@nestjs/common';
import { checkAddress } from './addresses.ts';
import { pool, TODAY } from './database.ts';
import { remember } from './searches.ts';

interface NewFlat {
  hostId: number;
  title: string;
  address: string;
  price: number;
}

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
    remember(city, rows);
    return rows;
  }

  /** Квартиры на куске карты: /flats/map?south=43.5&north=43.7&west=39.7&east=39.9 */
  @Get('map')
  async map(
    @Query('south') south: string, @Query('north') north: string,
    @Query('west') west: string, @Query('east') east: string,
  ) {
    const { rows } = await pool.query(
      `SELECT f.id, f.title, f.lat, f.lng, count(b.id)::integer AS bookings
       FROM flats AS f
       LEFT JOIN bookings AS b ON b.flat_id = f.id
       WHERE f.lat BETWEEN $1 AND $2
         AND f.lng BETWEEN $3 AND $4
       GROUP BY f.id
       ORDER BY f.id`,
      [south, north, west, east],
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

  /** Хозяин добавляет квартиру: { hostId, title, address, price } */
  @Post()
  async create(@Body() body: NewFlat) {
    const address = await checkAddress(body.address);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `INSERT INTO flats (host_id, title, city, address, price_per_night, lat, lng)
         VALUES ($1, $2, 'Сочи', $3, $4, 43.6, 39.7)
         RETURNING id, address`,
        [body.hostId, body.title, address, body.price],
      );
      await client.query('COMMIT');
      return rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
