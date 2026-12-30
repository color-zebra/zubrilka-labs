import { Controller, Get, Query } from '@nestjs/common';
import { current } from '../context.ts';
import { transaction } from '../db/index.ts';
import { FlatsTable } from '../flats/index.ts';
import { tripPrice } from '../prices/index.ts';
import { remember } from './cache.ts';

/** Неделя, которую показываем в рекламе. */
const ADVERT = { checkIn: '2031-12-01', checkOut: '2031-12-08' };

@Controller('flats')
export class SearchController {
  /** Поиск по городу: /flats?city=Сочи. weekPrice — цена недели из рекламы. */
  @Get()
  search(@Query('city') city = 'Сочи') {
    return remember(city, () => this.find(city));
  }

  private async find(city: string) {
    const flats = await transaction((tx) =>
      new FlatsTable(tx, current().tenant.id).inCity(city));
    return flats.map((flat) => ({
      id: flat.id, title: flat.title, nightPrice: flat.nightPrice,
      weekPrice: tripPrice(ADVERT, flat),
    }));
  }
}
