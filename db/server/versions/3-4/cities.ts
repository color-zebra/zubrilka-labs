import {
  Controller, Get, Param, ParseIntPipe, Query,
} from '@nestjs/common';
import { pool } from './database.ts';
import { quickly, redis } from './redis.ts';

@Controller('cities')
export class CitiesController {
  /** Двадцать лучших свободных квартир: /cities/1/free?from=2029-09-21&to=2029-09-23 */
  @Get(':id/free')
  async free(
    @Param('id', ParseIntPipe) id: number,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    const { rows } = await pool.query(
      `SELECT a.id, a.title, a.price_per_night,
              a.rating_avg, a.reviews_count
       FROM apartments AS a
       WHERE a.city_id = $1
         AND a.published_on IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM bookings AS b
           WHERE b.apartment_id = a.id
             AND b.status <> 'cancelled'
             AND b.check_out > '2029-09-10'
             AND daterange(b.check_in, b.check_out)
                 && daterange($2, $3)
         )
       ORDER BY a.rating_avg DESC NULLS LAST,
                a.reviews_count DESC, a.id
       LIMIT 20`,
      [id, from, to],
    );
    return rows;
  }

  /** Двадцать самых дешёвых свободных квартир: /cities/1/cheap?from=2029-09-21&to=2029-09-23 */
  @Get(':id/cheap')
  async cheap(
    @Param('id', ParseIntPipe) id: number,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    const { rows } = await pool.query(
      `SELECT a.id, a.title, a.price_per_night
       FROM apartments AS a
       WHERE a.city_id = $1
         AND a.published_on IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM bookings AS b
           WHERE b.apartment_id = a.id
             AND b.status <> 'cancelled'
             AND b.check_out > '2029-09-10'
             AND daterange(b.check_in, b.check_out)
                 && daterange($2, $3)
         )
       ORDER BY a.price_per_night, a.id
       LIMIT 20`,
      [id, from, to],
    );
    return rows;
  }

  /**
   * Сводка над списком: сколько нашлось и от какой цены. /cities/1/summary?from=2029-09-21&to=2029-09-23
   * Можно добавить число комнат: &rooms=2
   */
  @Get(':id/summary')
  async summary(
    @Param('id', ParseIntPipe) id: number,
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('rooms') rooms?: string,
  ) {
    const key = 'summary:' +
      [id, from, to, rooms ?? 'any'].join(':');
    const saved = await quickly(redis.get(key));
    if (saved) return JSON.parse(saved);

    const answer = await countFree(id, from, to, rooms);
    await quickly(
      redis.set(key, JSON.stringify(answer), { EX: 60 }),
    );
    return answer;
  }
}

/** Считает сводку по всем свободным квартирам города. */
export async function countFree(
  cityId: number,
  from: string,
  to: string,
  rooms?: string,
) {
  const { rows } = await pool.query(
    `SELECT count(*)::integer AS found,
            min(a.price_per_night) AS min_price,
            count(*) FILTER (WHERE a.pets_allowed)
              ::integer AS with_pets
     FROM apartments AS a
     WHERE a.city_id = $1
       AND a.published_on IS NOT NULL
       AND ($4::integer IS NULL OR a.rooms = $4)
       AND NOT EXISTS (
         SELECT 1 FROM bookings AS b
         WHERE b.apartment_id = a.id
           AND b.status <> 'cancelled'
           AND b.check_out > $2
           AND b.check_in < $3
       )`,
    [cityId, from, to, rooms],
  );
  return rows[0];
}
