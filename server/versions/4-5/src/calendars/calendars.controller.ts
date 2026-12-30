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
    const days = await download(body.url).then(readDays).catch((error) => {
      // Подробности — в журнал, для своих.
      console.log(`Календарь ${body.url}: ${error.message}`);
    });
    if (!days) throw new Refusal(422, 'Не получилось прочитать календарь. Проверьте ссылку');
    return { days };
  }
}
