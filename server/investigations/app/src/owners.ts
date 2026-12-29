import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { pool } from './database.ts';

@Controller('hosts')
export class OwnersController {
  /** Сводка хозяина: сколько ночей квартиры были заняты по месяцам прошлого года. /hosts/2/summary */
  @Get(':id/summary')
  async summary(@Param('id', ParseIntPipe) id: number) {
    const { rows } = await pool.query(
      `SELECT flat_id AS "flatId", check_in AS "from", check_out AS "to"
       FROM bookings
       WHERE flat_id IN (SELECT id FROM flats WHERE host_id = $1)
         AND status <> 'cancelled' AND check_in < '2031-01-01' AND check_out > '2030-01-01'`,
      [id],
    );
    const nights = new Map<string, number>();
    for (const { flatId, from, to } of rows) {
      for (let day = Date.parse(from); day < Date.parse(to); day += 86_400_000) {
        const key = `${flatId} ${new Date(day).toISOString().slice(0, 7)}`;
        nights.set(key, (nights.get(key) ?? 0) + 1);
      }
    }
    return Object.fromEntries(nights);
  }
}
