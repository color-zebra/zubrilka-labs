import {
  Body, ConflictException, Controller, Get, NotFoundException, Param, ParseIntPipe, Post, Query,
} from '@nestjs/common';
import { pool, TODAY } from './database.ts';

interface NewBooking {
  apartmentId: number;
  guestId: number;
  checkIn: string;
  checkOut: string;
  guestsCount?: number;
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
    const { checkIn, checkOut, guestsCount } = body;
    const { rows: apartments } = await pool.query(
      `SELECT price_per_night, rooms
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
    const [apartment] = apartments;
    const { rows } = await pool.query(
      `INSERT INTO bookings
         (apartment_id, guest_id, check_in,
          check_out, price_per_night, guests_count)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT DO NOTHING
       RETURNING id, status`,
      [apartmentId, guestId, checkIn, checkOut,
        apartment.price_per_night,
        guestsCount ?? apartment.rooms],
    );
    if (rows.length === 0) {
      throw new ConflictException('Даты заняты');
    }
    return rows[0];
  }

  @Post(':id/cancel')
  async cancel(
    @Param('id', ParseIntPipe) id: number,
  ) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `SELECT status FROM bookings
         WHERE id = $1
         FOR UPDATE`,
        [id],
      );
      if (rows.length === 0) {
        throw new NotFoundException('Такой брони нет');
      }
      if (rows[0].status === 'cancelled') {
        await client.query('COMMIT');
        return { id, status: 'cancelled' };
      }
      await client.query(
        `UPDATE bookings SET status = 'cancelled'
         WHERE id = $1`,
        [id],
      );
      await client.query(
        `INSERT INTO payments (booking_id, amount)
         SELECT booking_id, -sum(amount)
         FROM payments
         WHERE booking_id = $1
         GROUP BY booking_id
         HAVING sum(amount) <> 0`,
        [id],
      );
      await client.query('COMMIT');
      return { id, status: 'cancelled' };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  @Get()
  async list(
    @Query('guest', ParseIntPipe) guest: number,
  ) {
    const { rows } = await pool.query(
      `SELECT b.id, a.title, b.check_in,
              b.check_out, b.status,
              COALESCE(sum(p.amount), 0)::integer
                AS paid
       FROM bookings AS b
       JOIN apartments AS a
         ON a.id = b.apartment_id
       LEFT JOIN payments AS p
         ON p.booking_id = b.id
       WHERE b.guest_id = $1
       GROUP BY b.id, a.id
       ORDER BY b.check_in DESC, b.id DESC`,
      [guest],
    );
    return rows;
  }
}
