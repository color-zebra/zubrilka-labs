import { Body, Controller, Get, HttpCode, Patch, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { transaction } from '../db/index.ts';
import { FeedsTable } from '../feeds/index.ts';
import { PeopleTable } from '../people/index.ts';
import { cookie } from '../secrets.ts';
import { SessionsTable, whoCame } from '../sessions/index.ts';
import { ChangePassword } from './change-password.ts';

@Controller('me')
export class MeController {
  constructor(private readonly changePassword: ChangePassword) {}

  @Get()
  async show(@Req() request: Request) {
    const { name, email, city, about, bonus, verified } = await whoCame(request);
    return { name, email, city, about, bonus, verified };
  }

  /** Поправить профиль: { name, city, about }, можно не все. */
  @Patch()
  async change(
    @Req() request: Request,
    @Body() body: { name?: string; city?: string; about?: string },
  ) {
    const person = await whoCame(request);
    // Берём три своих поля. Что бы ещё ни прислали, дальше оно не пойдёт.
    const { name, city, about } = body;
    await transaction((tx) =>
      new PeopleTable(tx).update(person.id, { name, city, about }));
    return { saved: true };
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
