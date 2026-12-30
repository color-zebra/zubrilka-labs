import { Controller, Get, NotFoundException, Param, ParseIntPipe, Query } from '@nestjs/common';
import { currentTenant } from '../context.ts';
import { transaction } from '../db/db.ts';
import { FlatsTable, type Flat } from './flats.table.ts';
import { ReadyPages } from './pages.ts';

@Controller('flats')
export class FlatsController {
  private readonly pages = new ReadyPages<Flat>();

  /** Поиск по городу. */
  @Get()
  search(@Query('city') city: string) {
    return transaction((tx) => new FlatsTable(tx, currentTenant()).inCity(city));
  }

  @Get(':number')
  flat(@Param('number', ParseIntPipe) number: number) {
    return this.pages.take(`flat:${number}`, () => this.find(number));
  }

  /** Цена поездки: считается заново на каждый вопрос. */
  @Get(':number/quote')
  async quote(@Param('number', ParseIntPipe) number: number, @Query('nights') nights: string) {
    const { nightPrice } = await this.find(number);
    return { nightPrice, total: nightPrice * Number(nights) };
  }

  private async find(number: number) {
    const flat = await transaction((tx) => new FlatsTable(tx, currentTenant()).byNumber(number));
    if (!flat) throw new NotFoundException('Квартиры нет');
    return flat;
  }
}
