import { isWeekend, nightsOf, type Trip } from '../dates.ts';
import { minusPercent } from './percent.ts';

/** Условия, по которым считают цену: цена обычной ночи и скидка от семи ночей, процентов. */
export interface Terms {
  nightPrice: number;
  weekDiscount: number;
}

/** Цена поездки. */
export function tripPrice(trip: Trip, terms: Terms): number {
  let sum = 0;
  for (const night of nightsOf(trip)) {
    sum += isWeekend(night)
      ? Math.round(terms.nightPrice * 1.1)
      : terms.nightPrice;
  }
  if (nightsOf(trip).length < 7) return sum;
  return minusPercent(sum, terms.weekDiscount);
}
