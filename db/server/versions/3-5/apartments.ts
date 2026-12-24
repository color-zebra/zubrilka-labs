import {
  Body, Controller, Get, NotFoundException, Param, ParseIntPipe, Patch, Query,
} from '@nestjs/common';
import { bookingsOf } from './bookings.ts';
import { pool, transaction } from './database.ts';
import { quickly, redis } from './redis.ts';

/** Собирает карточку квартиры: три запроса к базе. */
export async function loadCard(id: number) {
  const { rows } = await pool.query(
    `SELECT a.id, a.title, a.description,
            a.rooms, a.price_per_night,
            c.name AS city, o.name AS host
     FROM apartments AS a
     JOIN cities AS c ON c.id = a.city_id
     JOIN owners AS o ON o.id = a.owner_id
     WHERE a.id = $1`,
    [id],
  );
  if (rows.length === 0) {
    throw new NotFoundException('Квартиры нет');
  }
  const { rows: amenities } = await pool.query(
    `SELECT m.name
     FROM apartment_amenities AS am
     JOIN amenities AS m ON m.id = am.amenity_id
     WHERE am.apartment_id = $1
     ORDER BY m.id`,
    [id],
  );
  const { rows: reviews } = await pool.query(
    `SELECT r.rating, r.body
     FROM bookings AS b
     JOIN reviews AS r ON r.booking_id = b.id
     WHERE b.apartment_id = $1
     ORDER BY r.created_at DESC, r.id DESC
     LIMIT 3`,
    [id],
  );
  return {
    ...rows[0],
    amenities: amenities.map((a) => a.name),
    reviews,
  };
}

const loading = new Map<number, Promise<unknown>>();

function loadOnce(id: number) {
  const started = loading.get(id);
  if (started) return started;

  const work = loadAndSave(id).finally(() => {
    loading.delete(id);
  });
  loading.set(id, work);
  return work;
}

async function loadAndSave(id: number) {
  const card = await loadCard(id);
  await quickly(
    redis.set(`card:${id}`, JSON.stringify(card), {
      EX: 600,
    }),
  );
  return card;
}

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

  /** Карточка квартиры с удобствами и тремя последними отзывами: /apartments/20 */
  @Get(':id')
  async card(@Param('id', ParseIntPipe) id: number) {
    const saved = await quickly(redis.get(`card:${id}`));
    if (saved) return JSON.parse(saved);
    return loadOnce(id);
  }

  /** Хозяин меняет цену: PATCH /apartments/20 с телом { "price": 5000 } */
  @Patch(':id')
  async changePrice(
    @Param('id', ParseIntPipe) id: number,
    @Body('price', ParseIntPipe) price: number,
  ) {
    const { rows } = await pool.query(
      `UPDATE apartments SET price_per_night = $2
       WHERE id = $1
       RETURNING id, price_per_night`,
      [id, price],
    );
    if (rows.length === 0) {
      throw new NotFoundException('Квартиры нет');
    }
    await quickly(redis.del(`card:${id}`));
    return rows[0];
  }
}
