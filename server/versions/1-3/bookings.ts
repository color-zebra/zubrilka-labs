import {
  BadRequestException, Body, ConflictException, Controller, Get, NotFoundException, Param, ParseIntPipe, Post,
} from '@nestjs/common';
import { pool } from './database.ts';

export interface NewBooking {
  flatId: number;
  guestName: string;
  guestEmail: string;
  checkIn: string;
  checkOut: string;
}

/** Похоже ли на адрес почты. */
function isEmail(text: string) {
  const [name, domain, ...rest] = text.split('@');
  if (!name || !domain || rest.length > 0) return false;
  if (/\s/.test(text)) return false;
  return domain.includes('.')
    && !domain.startsWith('.')
    && !domain.endsWith('.');
}

/** Сохраняет бронь; если даты заняты — ошибка. */
export async function saveBooking(booking: NewBooking) {
  const { flatId, guestName, guestEmail, checkIn, checkOut } = booking;
  const { rows: busy } = await pool.query(
    `SELECT id
     FROM bookings
     WHERE flat_id = $1
       AND status <> 'cancelled'
       AND check_in < $3
       AND check_out > $2`,
    [flatId, checkIn, checkOut],
  );
  if (busy.length > 0) throw new ConflictException('Даты заняты');
  const { rows } = await pool.query(
    `INSERT INTO bookings
       (flat_id, guest_name, guest_email, check_in, check_out, price_per_night)
     SELECT id, $2, $3, $4, $5, price_per_night
     FROM flats
     WHERE id = $1
     RETURNING id, status`,
    [flatId, guestName, guestEmail, checkIn, checkOut],
  );
  if (rows.length === 0) throw new NotFoundException('Квартиры нет');
  return rows[0] as { id: number; status: string };
}

@Controller('bookings')
export class BookingsController {
  @Get(':id')
  async booking(@Param('id', ParseIntPipe) id: number) {
    const { rows } = await pool.query(
      `SELECT id, flat_id, check_in, check_out, status
       FROM bookings
       WHERE id = $1`,
      [id],
    );
    if (rows.length === 0) throw new NotFoundException('Такой брони нет');
    return rows[0];
  }

  /** Новая бронь: { flatId, guestName, guestEmail, checkIn, checkOut } */
  @Post()
  create(@Body() body: NewBooking) {
    if (!isEmail(body.guestEmail)) {
      throw new BadRequestException('Проверьте почту');
    }
    return saveBooking(body);
  }
}
