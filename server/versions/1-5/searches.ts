import { Controller, Get } from '@nestjs/common';

/** Один поиск: что искали, когда и какие карточки показали. */
class Search {
  constructor(
    readonly city: string,
    readonly at: Date,
    readonly flats: object[],
  ) {}
}

const searches: Search[] = [];

/** Запоминает поиск для полки «Недавно искали». */
export function remember(city: string, flats: object[]) {
  searches.push(new Search(city, new Date(), flats));
  if (searches.length > 10) searches.shift();
}

@Controller('searches')
export class SearchesController {
  /** Десять последних поисков, новые сверху: /searches */
  @Get()
  recent() {
    return searches.slice(-10).reverse();
  }
}
