import {
  BadRequestException, Body, Controller, Get, HttpCode, NotFoundException, Param, ParseIntPipe, Post,
} from '@nestjs/common';
import { transaction } from '../db/index.ts';
import { JobsTable } from '../jobs/jobs.table.ts';
import { type NewStay, type StayState, StaysTable } from './stays.table.ts';

/** Что видит гость, пока операция идёт. */
const WORDS: Record<StayState, string> = {
  new: 'Проверяем даты',
  'dates-held': 'Даты за вами, списываем деньги',
  paid: 'Деньги получили, готовим код от двери',
  done: 'Ждём вас, вот код от двери',
  'undo-code': 'Не получилось. Возвращаем деньги',
  'undo-money': 'Не получилось. Возвращаем деньги',
  'undo-dates': 'Не получилось. Отменяем бронь',
  cancelled: 'Не получилось. Деньги мы не взяли или уже вернули',
};

@Controller('stays')
export class StaysController {
  /** Гость нажал «Забронировать». Ответ — сразу, дело — потом. */
  @Post()
  @HttpCode(202)
  async create(@Body() stay: NewStay) {
    if (!(stay?.price > 0) || !(stay.checkIn < stay.checkOut)) {
      throw new BadRequestException('Нужны даты и цена');
    }
    return transaction(async (tx) => {
      const id = await new StaysTable(tx).insert(stay);
      await new JobsTable(tx).add('stay', { stayId: id });
      return { id };
    });
  }

  @Get(':id')
  async show(@Param('id', ParseIntPipe) id: number) {
    const stay = await transaction((tx) => new StaysTable(tx).find(id));
    if (!stay) throw new NotFoundException('Такой операции нет');
    const { state, code } = stay;
    return { id, state, text: WORDS[state], code: state === 'done' ? code : null };
  }
}
