import {
  Body, ConflictException, Controller, Get, NotFoundException, Param, ParseIntPipe, Post, Query,
} from '@nestjs/common';
import { pool, TODAY } from './database.ts';

interface NewBooking {
  apartmentId: number;
  guestId: number;
  checkIn: string;
  checkOut: string;
}

/** Ближайшие брони квартиры, без отменённых. */
export async function bookingsOf(apartmentId: number) {
  const { rows } = await pool.query(
    `SELECT id, check_in, check_out, status
     FROM bookings
     WHERE apartment_id = $1
       AND check_in >= $2
       AND status <> 'cancelled'
     ORDER BY check_in`,
    [apartmentId, TODAY],
  );
  return rows;
}

@Controller('bookings')
export class BookingsController {
  @Post()
  async create(@Body() body: NewBooking) {
    const { apartmentId, guestId } = body;
    const { checkIn, checkOut } = body;
    const { rows: apartments } = await pool.query(
      `SELECT price_per_night
       FROM apartments
       WHERE id = $1`,
      [apartmentId],
    );
    if (apartments.length === 0) {
      throw new NotFoundException('Квартиры нет');
    }
    const { rows: busy } = await pool.query(
      `SELECT id
       FROM bookings
       WHERE apartment_id = $1
         AND status <> 'cancelled'
         AND check_in < $3
         AND check_out > $2`,
      [apartmentId, checkIn, checkOut],
    );
    if (busy.length > 0) {
      throw new ConflictException('Даты заняты');
    }
    // Цену берём из квартиры: дальше она живёт в брони своей жизнью.
    const { rows } = await pool.query(
      `INSERT INTO bookings
         (apartment_id, guest_id,
          check_in, check_out, price_per_night)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, status`,
      [apartmentId, guestId, checkIn, checkOut,
        apartments[0].price_per_night],
    );
    return rows[0];
  }

  @Post(':id/cancel')
  async cancel(@Param('id', ParseIntPipe) id: number) {
    // Два запроса подряд — берём из пула одно соединение на оба.
    const client = await pool.connect();
    const { rows } = await client.query('SELECT status FROM bookings WHERE id = $1', [id]);
    if (rows.length === 0) throw new NotFoundException('Такой брони нет');
    if (rows[0].status === 'cancelled') throw new ConflictException('Бронь уже отменена');

    await client.query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1`, [id]);
    client.release();
    return { id, status: 'cancelled' };
  }
}
