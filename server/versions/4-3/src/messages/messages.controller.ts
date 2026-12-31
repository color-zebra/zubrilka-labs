import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { FlatsTable } from '../flats/index.ts';
import { Mail } from '../mail/index.ts';
import { whoCame } from '../sessions/index.ts';
import { messageLetter } from './message-letter.ts';
import { MessagesTable } from './messages.table.ts';

@Controller()
export class MessagesController {
  constructor(private readonly mail: Mail) {}

  /** «Спросить хозяина»: { text }. Хозяину приходит письмо. */
  @Post('flats/:id/messages')
  async ask(@Req() request: Request, @Param('id') id: string, @Body() body: { text: string }) {
    const guest = await whoCame(request);
    const flat = await transaction((tx) => new FlatsTable(tx).find(Number(id)));
    if (!flat) throw new Refusal(404, 'Такой квартиры нет');
    await transaction((tx) => new MessagesTable(tx).insert(flat.id, guest.id, body.text));
    const letter = messageLetter(guest, flat, body.text);
    await this.mail.send(flat.email, letter.subject, letter.text, letter.html);
    return { sent: true };
  }

  /** Сообщения на странице хозяина. Разметку вокруг них рисует сайт. */
  @Get('messages')
  async list(@Req() request: Request) {
    const owner = await whoCame(request);
    return transaction((tx) => new MessagesTable(tx).toOwner(owner.id));
  }
}
