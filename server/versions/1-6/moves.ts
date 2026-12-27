import {
  Body, ConflictException, Controller, NotFoundException, Param, ParseIntPipe, Post,
} from '@nestjs/common';
import { pool } from './database.ts';

@Controller('bookings')
export class MovesController {
  /** Перенос брони на другие даты: { checkIn, checkOut } */
  @Post(':id/move')
  async move(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { checkIn: string; checkOut: string },
  ) {
    const client = await pool.connect();
    await client.query('BEGIN');
    // FOR UPDATE: пока переносим, эту бронь никто другой не изменит.
    const { rows: [booking] } = await client.query(
      'SELECT flat_id, status FROM bookings WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!booking) throw new NotFoundException('Такой брони нет');
    if (booking.status === 'cancelled') {
      throw new ConflictException('Бронь отменена');
    }
    const { rows: busy } = await client.query(
      `SELECT id
       FROM bookings
       WHERE flat_id = $1
         AND id <> $2
         AND status <> 'cancelled'
         AND check_in < $4
         AND check_out > $3`,
      [booking.flat_id, id, body.checkIn, body.checkOut],
    );
    if (busy.length > 0) {
      await client.query('ROLLBACK');
      client.release();
      throw new ConflictException('Даты заняты');
    }
    await client.query(
      'UPDATE bookings SET check_in = $2, check_out = $3 WHERE id = $1',
      [id, body.checkIn, body.checkOut],
    );
    await client.query('COMMIT');
    client.release();
    return { id, ...body };
  }
}
