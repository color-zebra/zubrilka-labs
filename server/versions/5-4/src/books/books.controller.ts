import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { closeDay } from './close-day.ts';
import { payout } from './payout.ts';

const check = (day: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Refusal(400, 'День пишут так: 2033-05-15');
};

@Controller('books')
export class BooksController {
  /** Сверить день: '2033-05-15'. В жизни это каждое утро делает расписание, а не человек. */
  @Post(':day')
  @HttpCode(200)
  close(@Param('day') day: string) {
    check(day);
    return closeDay(day);
  }

  /** Сколько за этот день придёт на счёт: { paid, refunded, fee, payout }, копейки. */
  @Get(':day/payout')
  payout(@Param('day') day: string) {
    check(day);
    return transaction((tx) => payout(tx, day));
  }
}
