import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Counters } from '../counters/index.ts';
import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { Mail } from '../mail/index.ts';
import { whoCame } from '../sessions/index.ts';
import { inviteLetter } from './invite-letter.ts';
import { InvitesTable } from './invites.table.ts';

/** Один адрес, без запятых и пробелов: письмо уходит одному человеку. */
const ONE_ADDRESS = /^[^\s,;<>"]+@[^\s,;<>"]+$/;

@Controller()
export class InvitesController {
  constructor(
    private readonly counters: Counters,
    private readonly mail: Mail,
  ) {}

  /** Позвать друга: { email, words }. Другу приходит письмо от «Ключа». */
  @Post('invites')
  async invite(@Req() request: Request, @Body() body: { email: string; words: string }) {
    const person = await whoCame(request);
    if (!ONE_ADDRESS.test(body.email)) throw new Refusal(422, 'Проверьте почту друга');
    const code = await transaction((tx) => new InvitesTable(tx).insert(person.id, body.email));
    const letter = inviteLetter(person, body.words, code);
    await this.mail.send(body.email, letter.subject, letter.text, letter.html);
    return { code };
  }

  /** «Кого я позвал». Страница знает номер человека и подставляет его в адрес. */
  @Get('people/:id/invites')
  async list(@Req() request: Request, @Param('id') id: string) {
    await whoCame(request);
    return transaction((tx) => new InvitesTable(tx).of(Number(id)));
  }
}
