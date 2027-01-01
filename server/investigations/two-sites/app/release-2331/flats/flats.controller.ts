import { Controller, Get, NotFoundException, Param, ParseIntPipe, Query } from '@nestjs/common';
import { currentTenant } from '../context.ts';
import { transaction } from '../db/db.ts';
import { FlatsTable } from './flats.table.ts';
import { Gather } from './gather.ts';

@Controller('flats')
export class FlatsController {
  /** Страницы открывают чаще всего остального: соседние вопросы о квартирах идут в базу одним запросом. */
  private readonly flats = new Gather((numbers) => transaction((tx) => new FlatsTable(tx, currentTenant()).byNumbers(numbers)));

  /** Поиск по городу. */
  @Get()
  search(@Query('city') city: string) {
    return transaction((tx) => new FlatsTable(tx, currentTenant()).inCity(city));
  }

  @Get(':number')
  async flat(@Param('number', ParseIntPipe) number: number) {
    const flat = await this.flats.take(number);
    if (!flat) throw new NotFoundException('Квартиры нет');
    return flat;
  }

  /** Цена поездки: считается заново на каждый вопрос. */
  @Get(':number/quote')
  async quote(@Param('number', ParseIntPipe) number: number, @Query('nights') nights: string) {
    const flat = await transaction((tx) => new FlatsTable(tx, currentTenant()).byNumber(number));
    if (!flat) throw new NotFoundException('Квартиры нет');
    return { nightPrice: flat.nightPrice, total: flat.nightPrice * Number(nights) };
  }
}
