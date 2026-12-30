import { Controller, Get, NotFoundException, Param, ParseIntPipe } from '@nestjs/common';
import { current } from '../context.ts';
import { transaction } from '../db/index.ts';
import { FlatsTable } from './flats.table.ts';

@Controller('flats')
export class FlatsController {
  /** Страница квартиры: /flats/7 */
  @Get(':id')
  async flat(@Param('id', ParseIntPipe) id: number) {
    const flat = await transaction((tx) =>
      new FlatsTable(tx, current().tenant.id).find(id));
    if (!flat) throw new NotFoundException('Квартиры нет');
    const { title, city, nightPrice } = flat;
    return { id, title, city, nightPrice };
  }
}
