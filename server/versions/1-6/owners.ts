import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { pool } from './database.ts';

interface Stay {
  flatId: number;
  from: string;
  to: string;
}

/** Все дни прошлого года: '2030-01-01', '2030-01-02', … */
const DAYS = Array.from({ length: 365 }, (_, n) =>
  new Date(Date.UTC(2030, 0, 1 + n)).toISOString().slice(0, 10));

/** Сколько ночей квартира была занята в каждом месяце. Ночь с to на следующий день уже свободна. */
function countNights(flatId: number, stays: Stay[]) {
  const months = Array<number>(12).fill(0);
  for (const day of DAYS) {
    const busy = stays.some((stay) =>
      stay.flatId === flatId && stay.from <= day && day < stay.to);
    if (busy) months[Number(day.slice(5, 7)) - 1] += 1;
  }
  return months;
}

@Controller('hosts')
export class OwnersController {
  /** Сводка хозяина за прошлый год: /hosts/2/summary */
  @Get(':id/summary')
  async summary(@Param('id', ParseIntPipe) id: number) {
    const { rows: flats } = await pool.query(
      `SELECT id, title
       FROM flats
       WHERE host_id = $1
       ORDER BY id`,
      [id],
    );
    const { rows: stays } = await pool.query(
      `SELECT flat_id AS "flatId", check_in AS "from", check_out AS "to"
       FROM bookings
       WHERE status <> 'cancelled'
         AND check_in < '2031-01-01'
         AND check_out > '2030-01-01'
       ORDER BY id`,
    );
    return flats.map((flat) => ({
      flatId: flat.id,
      title: flat.title,
      nights: countNights(flat.id, stays),
    }));
  }
}
