import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { pool, TODAY } from './database.ts';

/** Последний отзыв о квартире. */
async function lastReviewOf(apartmentId: number) {
  const { rows } = await pool.query(
    `SELECT r.rating, r.body
     FROM bookings AS b
     JOIN reviews AS r ON r.booking_id = b.id
     WHERE b.apartment_id = $1
     ORDER BY r.created_at DESC
     LIMIT 1`,
    [apartmentId],
  );
  return rows[0] ?? null;
}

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
      [apartments.map((a) => a.id), TODAY],
    );
    const byApartment = Map.groupBy(
      bookings,
      (booking) => booking.apartment_id,
    );
    for (const apartment of apartments) {
      apartment.bookings =
        byApartment.get(apartment.id) ?? [];
      apartment.lastReview = await lastReviewOf(apartment.id);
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
