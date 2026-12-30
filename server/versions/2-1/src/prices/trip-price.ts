import { isWeekend, nightsOf, type Trip } from '../dates.ts';

/** Условия, по которым считают цену: цена обычной ночи и скидка от семи ночей, процентов. */
export interface Terms {
  nightPrice: number;
  weekDiscount: number;
}

/** Цена поездки. */
export function tripPrice(trip: Trip, terms: Terms): number {
  throw new Error('Правило цены ещё не написано');
}
