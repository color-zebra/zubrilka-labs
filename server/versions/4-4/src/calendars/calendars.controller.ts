import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Refusal } from '../errors.ts';
import { whoCame } from '../sessions/index.ts';
import { download } from './download.ts';
import { readDays } from './read-days.ts';

@Controller('me/calendars')
export class CalendarsController {
  /** Хозяин даёт ссылку на свой календарь с другого сайта: { url }. Отвечаем, какие дни там заняты. */
  @Post()
  @HttpCode(200)
  async read(@Req() request: Request, @Body() body: { url: string }) {
    await whoCame(request);
    const text = await download(body.url);
    const days = readDays(text);
    if (!days) throw new Refusal(422, `Это не календарь: ${text.slice(0, 300)}`);
    return { days };
  }
}
