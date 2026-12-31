import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { TRIES_PER_CODE } from '../limits.ts';
import { PeopleTable } from '../people/index.ts';
import { SessionsTable } from '../sessions/index.ts';
import { toPhone } from '../sms/index.ts';
import { addressOf } from './address.ts';
import { CodesTable } from './codes.table.ts';
import { SendCode } from './send-code.ts';

@Controller('codes')
export class CodesController {
  constructor(private readonly sendCode: SendCode) {}

  /** «Получить код»: { phone }. */
  @Post()
  @HttpCode(200)
  async send(@Body() body: { phone: string }, @Req() request: Request) {
    await this.sendCode.run(body.phone, addressOf(request));
    return { sent: true };
  }

  /** «Войти»: { phone, code }. */
  @Post('check')
  @HttpCode(200)
  async check(
    @Body() body: { phone: string; code: string },
    @Res({ passthrough: true }) response: Response,
  ) {
    const phone = toPhone(body.phone);
    const found = await transaction((tx) => new CodesTable(tx).addTry(phone));
    if (!found || found.tries > TRIES_PER_CODE || found.code !== body.code) {
      throw new Refusal(401, 'Код не подошёл');
    }
    return transaction(async (tx) => {
      await new CodesTable(tx).delete(phone);
      const person = await new PeopleTable(tx).byPhone(phone);
      if (!person) return { name: null };
      await new SessionsTable(tx).open(person.id, response);
      return { name: person.name };
    });
  }
}
