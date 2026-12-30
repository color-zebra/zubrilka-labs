import { Controller, Get, Query } from '@nestjs/common';
import { transaction } from '../db/index.ts';
import { FlatsTable } from '../flats/index.ts';
import { minusPercent } from '../prices/percent.ts';

/** Неделя, которую показываем в рекламе. */
const ADVERT = { checkIn: '2031-12-01', checkOut: '2031-12-08' };

@Controller('flats')
export class SearchController {
  /** Поиск по городу: /flats?city=Сочи. weekPrice — цена недели из рекламы. */
  @Get()
  async search(@Query('city') city = 'Сочи') {
    const flats = await transaction((tx) => new FlatsTable(tx).inCity(city));
    return flats.map((flat) => ({
      id: flat.id, title: flat.title, nightPrice: flat.nightPrice,
      weekPrice: minusPercent(flat.nightPrice * 7, flat.weekDiscount),
    }));
  }
}
