import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { AcceptEvent, type BankEvent } from './accept.ts';

/** Сюда стучится сам банк. Получил 200 — событие доставлено. Не получил — пришлёт его ещё раз. */
@Controller('bank/events')
export class BankEventsController {
  constructor(private readonly acceptEvent: AcceptEvent) {}

  @Post()
  @HttpCode(200)
  async accept(@Body() event: BankEvent) {
    await this.acceptEvent.run(event);
    return { ok: true };
  }
}
