import { Controller, Get, Header, Param } from '@nestjs/common';
import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { FeedsTable } from './feeds.table.ts';

@Controller('feeds')
export class FeedsController {
  /** Календарь поездок. Его открывает телефон, поэтому входа здесь нет. */
  @Get(':secret')
  @Header('content-type', 'text/calendar; charset=utf-8')
  async open(@Param('secret') secret: string) {
    return transaction(async (tx) => {
      const personId = await new FeedsTable(tx).ownerOf(secret);
      if (!personId) throw new Refusal(404, 'Такой ссылки нет. Возьмите новую в кабинете');
      const { rows } = await tx.query(
        'SELECT city, day FROM stays WHERE person_id = $1 ORDER BY day', [personId],
      );
      const events = rows.map(({ city, day }) =>
        `BEGIN:VEVENT\nDTSTART;VALUE=DATE:${day.replaceAll('-', '')}\nSUMMARY:Поездка, ${city}\nEND:VEVENT`);
      return ['BEGIN:VCALENDAR', ...events, 'END:VCALENDAR'].join('\n');
    });
  }
}
