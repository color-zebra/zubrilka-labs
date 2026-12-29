import { Body, Controller, Get, Headers, HttpCode, Param, ParseIntPipe, Post, UnauthorizedException } from '@nestjs/common';
import { pool, TODAY } from './database.ts';
import { isPassword } from './passwords.ts';

@Controller()
export class LoginsController {
  /** Гость входит: { email, password } */
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: { id: number; password: string }) {
    const { rows: [guest] } = await pool.query('SELECT id, password_salt, password_hash FROM guests WHERE id = $1', [body.id]);
    if (!guest || !await isPassword(body.password, guest.password_salt, guest.password_hash)) {
      throw new UnauthorizedException('Почта или пароль не подходят');
    }
    return { id: guest.id };
  }

  /** Партнёр забирает занятые даты квартиры. Имя и пароль агентства он присылает в каждом запросе. */
  @Get('partner/calendar/:id')
  async calendar(@Param('id', ParseIntPipe) id: number, @Headers('authorization') header = '') {
    const [login, password = ''] = Buffer.from(header.replace('Basic ', ''), 'base64').toString().split(':');
    const { rows: [agency] } = await pool.query('SELECT password_salt, password_hash FROM agencies WHERE login = $1', [login]);
    if (!agency || !await isPassword(password, agency.password_salt, agency.password_hash)) {
      throw new UnauthorizedException('Имя или пароль агентства не подходят');
    }
    const { rows } = await pool.query(
      `SELECT check_in, check_out FROM bookings WHERE flat_id = $1 AND check_out > $2 AND status <> 'cancelled' ORDER BY check_in`,
      [id, TODAY],
    );
    return rows;
  }
}
