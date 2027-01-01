import { Controller, HttpCode, Param, Post } from '@nestjs/common';
import { Refusal } from '../errors.ts';
import { closeDay } from './close-day.ts';

@Controller('books')
export class BooksController {
  /** Сверить день: '2033-05-15'. В жизни это каждое утро делает расписание, а не человек. */
  @Post(':day')
  @HttpCode(200)
  close(@Param('day') day: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Refusal(400, 'День пишут так: 2033-05-15');
    return closeDay(day);
  }
}
