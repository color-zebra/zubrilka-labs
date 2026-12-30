import {
  Controller, Get, NotFoundException, Param, ParseIntPipe, Query,
} from '@nestjs/common';
import { isWeekend, nightsOf, readTrip, type Trip } from '../dates.ts';
import { transaction } from '../db/index.ts';
import { FlatsTable } from '../flats/index.ts';

@Controller('flats')
export class PricesController {
  /** Цена на странице: /flats/7/price?checkIn=2031-12-05&checkOut=2031-12-12 */
  @Get(':id/price')
  async price(@Param('id', ParseIntPipe) id: number, @Query() query: Trip) {
    const trip = readTrip(query);
    const flat = await transaction((tx) => new FlatsTable(tx).find(id));
    if (!flat) throw new NotFoundException('Квартиры нет');
    let sum = 0;
    for (const night of nightsOf(trip)) {
      sum += isWeekend(night)
        ? Math.round(flat.nightPrice * 1.1)
        : flat.nightPrice;
    }
    if (nightsOf(trip).length >= 7) sum = Math.round(sum * 0.9);
    return { price: sum };
  }
}
