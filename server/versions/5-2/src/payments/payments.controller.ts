import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, type RawBodyRequest, Req } from '@nestjs/common';
import type { Request } from 'express';
import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { whoCame } from '../guests/index.ts';
import { accept } from './accept.ts';
import { isGenuine } from './is-genuine.ts';
import { pay } from './pay.ts';
import { TEXT, thanks } from './thanks.ts';

@Controller()
export class PaymentsController {
  /** Начать оплату брони: { amount }, копейки. */
  @Post('bookings/:id/pay')
  @HttpCode(200)
  pay(@Req() request: Request, @Param('id', ParseIntPipe) id: number, @Body() form: { amount: number }) {
    return pay(whoCame(request), id, form);
  }

  /** Страница «Спасибо» спрашивает, что с платежом. */
  @Get('payments/:id')
  async state(@Param('id') id: string) {
    const state = await transaction((tx) => thanks(tx, id));
    return { state, text: TEXT[state] };
  }

  /** Сюда платёжный сервис присылает сообщения. Не ответим 200 — пришлёт снова. */
  @Post('payment-events')
  @HttpCode(200)
  async receive(@Req() request: RawBodyRequest<Request>) {
    const raw = request.rawBody!;
    if (!isGenuine(raw, request.header('pay-signature'))) throw new Refusal(401, 'Подпись неверна');
    await accept(JSON.parse(raw.toString()));
    return { ok: true };
  }
}
