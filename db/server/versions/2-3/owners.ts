import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { bookingsOf } from './bookings.ts';
import { pool, TODAY } from './database.ts';

@Controller('owners')
export class OwnersController {
  /** Кабинет хозяина: все его квартиры с ближайшими бронями. /owners/2/apartments */
  @Get(':id/apartments')
  async apartments(@Param('id', ParseIntPipe) id: number) {
    const { rows: apartments } = await pool.query(
      `SELECT id, title
       FROM apartments
       WHERE owner_id = $1
       ORDER BY id`,
      [id],
    );
    for (const apartment of apartments) {
      apartment.bookings = await bookingsOf(apartment.id);
    }
    return apartments;
  }

  /** Доход по броням с заездом в этом месяце: /owners/2/report?month=2029-08 */
  @Get(':id/report')
  async report(@Param('id', ParseIntPipe) id: number, @Query('month') month: string) {
    const { rows } = await pool.query(
      `SELECT a.id, a.title, sum(p.amount)::integer AS income
       FROM apartments AS a
       JOIN bookings AS b ON b.apartment_id = a.id
       JOIN payments AS p ON p.booking_id = b.id
       WHERE a.owner_id = $1
         AND to_char(b.check_in, 'YYYY-MM') = $2
       GROUP BY a.id
       ORDER BY income DESC, a.id`,
      [id, month],
    );
    return rows;
  }
}
