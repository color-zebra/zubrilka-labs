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
    if (code !== CODE) {
      throw new UnauthorizedException('Код не подошёл');
    }
    return { email };
  }
}
