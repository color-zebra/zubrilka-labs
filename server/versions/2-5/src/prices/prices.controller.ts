import {
  Controller, Get, NotFoundException, Param, ParseIntPipe, Query,
} from '@nestjs/common';
import { current } from '../context.ts';
import { readTrip, type Trip } from '../dates.ts';
import { transaction } from '../db/index.ts';
import { FlatsTable } from '../flats/index.ts';
import { tripPrice } from './trip-price.ts';

@Controller('flats')
export class PricesController {
  /** Цена на странице: /flats/7/price?checkIn=2031-12-05&checkOut=2031-12-12 */
  @Get(':id/price')
  async price(@Param('id', ParseIntPipe) id: number, @Query() query: Trip) {
    const trip = readTrip(query);
    const flat = await transaction((tx) =>
      new FlatsTable(tx, current().tenant.id).find(id));
    if (!flat) throw new NotFoundException('Квартиры нет');
    return { price: tripPrice(trip, flat) };
  }
}
