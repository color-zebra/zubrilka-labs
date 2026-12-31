import { Controller, Get, Headers, UnauthorizedException } from '@nestjs/common';
import { current } from './context.ts';
import { query } from './db/db.ts';
import { findSession } from './login/sessions.ts';

/** Поездки гостя: адрес и код от двери. */
@Controller('bookings')
export class BookingsController {
  @Get('mine')
  async mine(@Headers('cookie') cookie = '') {
    const session = await findSession(cookie.slice('session='.length));
    if (session?.kind !== 'guest') throw new UnauthorizedException('Войдите');
    current()!.who = `guest=${session.person}`;
    return query('SELECT id, city, address, check_in, door_code FROM guest_bookings WHERE guest_id = $1', [session.person]);
  }
}
