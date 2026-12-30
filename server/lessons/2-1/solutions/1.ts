/** Цена поездки. */
export function tripPrice(trip: Trip, terms: Terms): number {
  let sum = 0;
  for (const night of nightsOf(trip)) {
    sum += isWeekend(night)
      ? Math.round(terms.nightPrice * 1.1)
      : terms.nightPrice;
  }
  if (nightsOf(trip).length < 7) return sum;
  return Math.round(sum * (100 - terms.weekDiscount) / 100);
}

// prices/prices.controller.ts
import { tripPrice } from './trip-price.ts';

@Get(':id/price')
async price(@Param('id', ParseIntPipe) id: number, @Query() query: Trip) {
  const trip = readTrip(query);
  const flat = await transaction((tx) => new FlatsTable(tx).find(id));
  if (!flat) throw new NotFoundException('Квартиры нет');
  return { price: tripPrice(trip, flat) };
}
