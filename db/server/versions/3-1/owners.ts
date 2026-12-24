import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { pool, TODAY } from './database.ts';

@Controller('owners')
export class OwnersController {
  /** Кабинет хозяина: все его квартиры с ближайшими бронями и последним отзывом. /owners/2/apartments */
  @Get(':id/apartments')
  async apartments(
    @Param('id', ParseIntPipe) id: number,
  ) {
    const { rows: apartments } = await pool.query(
      `SELECT id, title
       FROM apartments
       WHERE owner_id = $1
       ORDER BY id`,
      [id],
    );
    const ids = apartments.map((a) => a.id);
    const { rows: bookings } = await pool.query(
      `SELECT b.id, b.apartment_id, b.check_in,
              b.check_out, b.status,
              g.name AS guest
       FROM bookings AS b
       JOIN guests AS g ON g.id = b.guest_id
       WHERE b.apartment_id = ANY($1)
         AND b.check_in >= $2
         AND b.status <> 'cancelled'
       ORDER BY b.check_in`,
      [ids, TODAY],
    );
    const { rows: reviews } = await pool.query(
      `SELECT apartment_id, rating, body
       FROM (
         SELECT b.apartment_id, r.rating, r.body,
                row_number() OVER (
                  PARTITION BY b.apartment_id
                  ORDER BY r.created_at DESC,
                           r.id DESC
                ) AS place
         FROM bookings AS b
         JOIN reviews AS r ON r.booking_id = b.id
         WHERE b.apartment_id = ANY($1)
       ) AS ranked
       WHERE place = 1`,
      [ids],
    );
    const byApartment = Map.groupBy(
      bookings,
      (booking) => booking.apartment_id,
    );
    const lastReview = new Map(
      reviews.map(({ apartment_id, ...review }) => [
        apartment_id,
        review,
      ]),
    );
    for (const apartment of apartments) {
      apartment.bookings =
        byApartment.get(apartment.id) ?? [];
      apartment.lastReview =
        lastReview.get(apartment.id) ?? null;
    }
    return apartments;
  }

  /** Доход по броням с заездом в этом месяце: /owners/2/report?month=2029-08 */
  @Get(':id/report')
  async report(
    @Param('id', ParseIntPipe) id: number,
    @Query('month') month: string,
  ) {
    const { rows } = await pool.query(
      `SELECT a.id, a.title,
              sum(p.amount)::integer AS income
       FROM apartments AS a
       JOIN bookings AS b ON b.apartment_id = a.id
       JOIN payments AS p ON p.booking_id = b.id
       WHERE a.owner_id = $1
         AND b.check_in >= $2::date
         AND b.check_in
           < $2::date + interval '1 month'
       GROUP BY a.id
       ORDER BY income DESC, a.id`,
      [id, `${month}-01`],
    );
    return rows;
  }
}
