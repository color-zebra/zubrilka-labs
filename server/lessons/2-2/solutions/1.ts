/** Задание 1. В чужой модуль — только через его index.ts. */
export const doors = {
  name: 'в чужой модуль — только через дверь',
  severity: 'error',
  from: { path: '^src/([^/]+)/' },
  to: {
    path: '^src/[^/]+/',
    pathNot: ['^src/$1/', '^src/[^/]+/index\\.ts$'],
  },
};

// search/search.controller.ts — файл целиком
import { Controller, Get, Query } from '@nestjs/common';
import { transaction } from '../db/index.ts';
import { FlatsTable } from '../flats/index.ts';
import { tripPrice } from '../prices/index.ts';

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
      weekPrice: tripPrice(ADVERT, flat),
    }));
  }
}
