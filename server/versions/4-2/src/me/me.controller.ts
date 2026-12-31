import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { FeedsTable } from '../feeds/index.ts';
import { cookie } from '../secrets.ts';
import { SessionsTable } from '../sessions/index.ts';
import { ChangePassword } from './change-password.ts';

/** Кто пришёл. Не вошёл — 401. */
async function whoCame(request: Request) {
  const person = await transaction((tx) =>
    new SessionsTable(tx).whoIs(cookie(request, 'sid')));
  if (!person) throw new Refusal(401, 'Войдите');
  return person;
}

@Controller('me')
export class MeController {
  constructor(private readonly changePassword: ChangePassword) {}

  @Get()
  async show(@Req() request: Request) {
    const { name, email } = await whoCame(request);
    return { name, email };
  }

  /** Новая ссылка на календарь. */
  @Post('feed')
  async feed(@Req() request: Request) {
    const person = await whoCame(request);
    const secret = await transaction((tx) => new FeedsTable(tx).give(person.id));
    return { url: `/feeds/${secret}` };
  }

  /** Сменить пароль: { old, fresh }. */
  @Post('password')
  @HttpCode(200)
  async password(@Req() request: Request, @Body() body: { old: string; fresh: string }) {
    const person = await whoCame(request);
    await this.changePassword.run(
      person, body.old, body.fresh, cookie(request, 'sid')!, cookie(request, 'device'),
    );
    return { changed: true };
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() request: Request) {
    const secret = cookie(request, 'sid');
    if (secret) await transaction((tx) => new SessionsTable(tx).close(secret));
    return { closed: true };
  }
}
