import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { addressOf } from '../codes/index.ts';
import { transaction } from '../db/index.ts';
import { giveSession } from '../sessions/index.ts';
import { Login } from './login.ts';

@Controller('login')
export class LoginController {
  constructor(private readonly login: Login) {}

  /** «Войти»: { email, password }. */
  @Post()
  @HttpCode(200)
  async run(
    @Body() body: { email: string; password: string },
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const person = await this.login.run(body.email, body.password, addressOf(request));
    await transaction((tx) => giveSession(tx, person.id, response));
    return { name: person.name };
  }
}
