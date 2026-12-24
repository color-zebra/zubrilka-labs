import {
  Body, Controller, HttpCode, HttpException, HttpStatus, Post, UnauthorizedException,
} from '@nestjs/common';
import { quickly, redis } from './redis.ts';

// Письма лаборатория не шлёт, поэтому код у всех один.
const CODE = '4821';

@Controller('login')
export class LoginController {
  /** Вход по коду из письма: POST /login с телом { "email": "…", "code": "4821" } */
  @Post()
  @HttpCode(200)
  async login(
    @Body('email') email: string,
    @Body('code') code: string,
  ) {
    const key = `attempts:${email.toLowerCase()}`;
    const replies = await quickly(
      redis
        .multi()
        .set(key, 0, { EX: 900, NX: true })
        .incr(key)
        .exec(),
    );
    const attempts = Number(replies?.[1] ?? 0);
    if (attempts > 5) {
      throw new HttpException(
        'Слишком много попыток',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (code !== CODE) {
      throw new UnauthorizedException('Код не подошёл');
    }
    await quickly(redis.del(key));
    return { email };
  }
}
