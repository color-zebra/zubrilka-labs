import { Controller, Get, Query } from '@nestjs/common';
import { transaction } from '../db/index.ts';
import { FlatsTable } from '../flats/index.ts';

@Controller('flats')
export class SearchController {
  /** Поиск по городу: /flats?city=Сочи */
  @Get()
  async search(@Query('city') city = 'Сочи') {
    const flats = await transaction((tx) => new FlatsTable(tx).inCity(city));
    return flats.map(({ id, title, nightPrice }) => ({ id, title, nightPrice }));
  }
}
