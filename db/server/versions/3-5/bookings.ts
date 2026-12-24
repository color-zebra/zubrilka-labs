import {
  Body, ConflictException, Controller, Get, NotFoundException, Param, ParseIntPipe, Post, Query,
} from '@nestjs/common';
import type pg from 'pg';
import { clickhouse } from './clickhouse.ts';
import { pool, TODAY, transaction } from './database.ts';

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

/** Бронь в том виде, в каком о ней узнаёт аналитика. */
interface Booking {
  booking_id: number;
  apartment_id: number;
  check_in: string;
  nights: number;
  amount: number;
}

/** Что рассказать о брони: столбцы для RETURNING. */
const ABOUT = `id AS booking_id, apartment_id, check_in,
  check_out - check_in AS nights,
  (check_out - check_in) * price_per_night AS amount`;

/** Сохраняет бронь. db — пул или соединение, на котором открыта транзакция. */
async function insertBooking(
  db: pg.Pool | pg.PoolClient,
  body: NewBooking,
): Promise<Booking> {
  const { apartmentId, guestId } = body;
  const { checkIn, checkOut, guestsCount } = body;
  const { rows: apartments } = await db.query(
    'SELECT price_per_night, rooms FROM apartments WHERE id = $1',
    [apartmentId],
  );
  if (apartments.length === 0) {
    throw new NotFoundException('Квартиры нет');
  }
  const [apartment] = apartments;
  const { rows } = await db.query(
    `INSERT INTO bookings
       (apartment_id, guest_id, check_in,
        check_out, price_per_night, guests_count)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT DO NOTHING
     RETURNING ${ABOUT}`,
    [apartmentId, guestId, checkIn, checkOut,
      apartment.price_per_night,
      guestsCount ?? apartment.rooms],
  );
  if (rows.length === 0) {
    throw new ConflictException('Даты заняты');
  }
  return rows[0];
}

/** Отменяет бронь и возвращает деньги. Отменена раньше — null: менять было нечего. */
async function cancelBooking(
  client: pg.PoolClient,
  id: number,
): Promise<Booking | null> {
  const { rows: found } = await client.query(
    'SELECT status FROM bookings WHERE id = $1 FOR UPDATE',
    [id],
  );
  if (found.length === 0) {
    throw new NotFoundException('Такой брони нет');
  }
  if (found[0].status === 'cancelled') return null;
  const { rows } = await client.query(
    `UPDATE bookings SET status = 'cancelled'
     WHERE id = $1
     RETURNING ${ABOUT}`,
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
  return rows[0];
}

/** Рассказывает аналитике о брони. Не вышло — гость об этом не узнает, только журнал. */
async function sendEvent(kind: string, booking: Booking) {
  try {
    await clickhouse.insert({
      table: 'booking_log',
      values: [{ kind, ...booking }],
      format: 'JSONEachRow',
    });
  } catch (error) {
    console.warn(`Событие потеряно: ${(error as Error).message}`);
  }
}

@Controller('bookings')
export class BookingsController {
  @Post()
  async create(@Body() body: NewBooking) {
    const booking = await insertBooking(pool, body);
    await sendEvent('booking', booking);
    return { id: booking.booking_id, status: 'new' };
  }

  @Post(':id/cancel')
  async cancel(@Param('id', ParseIntPipe) id: number) {
    const booking = await transaction(
      (client) => cancelBooking(client, id),
    );
    if (booking) await sendEvent('cancel', booking);
    return { id, status: 'cancelled' };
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
