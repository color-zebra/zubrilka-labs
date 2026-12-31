import { scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Body, Controller, HttpException, Ip, Post, UnauthorizedException } from '@nestjs/common';
import { query } from '../db/db.ts';
import { log } from '../log.ts';
import { takeAttempt, returnAttempt } from './limiter.ts';
import { openSession } from './sessions.ts';

const hashOf = promisify<string, string, number, object, Buffer>(scrypt);
const COST = { N: 2 ** 14, r: 8, p: 5, maxmem: 64 * 1024 * 1024 };

@Controller('login')
export class LoginController {
  /** Гость и хозяин: почта и пароль. */
  @Post()
  async byPassword(@Ip() address: string, @Body() body: { email: string; password: string }) {
    if (!(await takeAttempt(address))) {
      log('WARN', 'login', `address=${address} email=${body.email} refused: too many attempts from address`);
      throw new HttpException('Слишком много попыток. Подождите десять минут', 429);
    }
    const [guest] = await query('SELECT id, salt, hash FROM guests WHERE email = $1', [body.email]);
    // Для незнакомой почты отпечаток считают тоже, иначе её выдаст время ответа.
    const hash = await hashOf(body.password, guest?.salt ?? 'no-guest', 32, COST);
    if (!guest || !timingSafeEqual(hash, Buffer.from(guest.hash, 'hex'))) {
      log('INFO', 'login', `address=${address} email=${body.email} ${guest ? 'wrong password' : 'unknown email'}`);
      throw new UnauthorizedException('Неверная почта или пароль');
    }
    await returnAttempt(address);
    log('INFO', 'login', `address=${address} email=${body.email} ok`);
    return { session: await openSession(guest.id, 'guest') };
  }

  /** Сотрудник компании: его узнал банк и прислал обратно. */
  @Post('company')
  async byCompany(@Body() body: { email: string }) {
    const [person] = await query('SELECT id FROM people WHERE email = $1 AND active', [body.email]);
    if (!person) throw new UnauthorizedException('Такого сотрудника нет');
    log('INFO', 'login', `person=${person.id} ok, by company`);
    return { session: await openSession(person.id, 'staff') };
  }
}
