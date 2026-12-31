import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { addressOf } from '../codes/index.ts';
import { transaction } from '../db/index.ts';
import { DevicesTable } from '../devices/index.ts';
import type { Person } from '../people/index.ts';
import { cookie } from '../secrets.ts';
import { SessionsTable } from '../sessions/index.ts';
import { Login } from './login.ts';
import { LoginByCode } from './login-by-code.ts';

/** Человек вошёл: открываем сессию, а новый браузер с этой минуты знакомый. */
const letIn = (person: Person, response: Response, known = false) =>
  transaction(async (tx) => {
    await new SessionsTable(tx).open(person.id, response);
    if (!known) await new DevicesTable(tx).remember(person.id, response);
    return { name: person.name };
  });

@Controller('login')
export class LoginController {
  constructor(
    private readonly login: Login,
    private readonly byCode: LoginByCode,
  ) {}

  /** «Войти»: { email, password }. */
  @Post()
  @HttpCode(200)
  async run(
    @Body() body: { email: string; password: string },
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { person, known } = await this.login.run(
      body.email, body.password, addressOf(request), cookie(request, 'device'),
    );
    if (known) return letIn(person, response, known);
    await this.byCode.send(person);
    response.status(202);
    return { next: 'code' };
  }

  /** «Подтвердить»: { email, code }. */
  @Post('code')
  @HttpCode(200)
  async code(
    @Body() body: { email: string; code: string },
    @Res({ passthrough: true }) response: Response,
  ) {
    return letIn(await this.byCode.check(body.email, body.code), response);
  }
}
