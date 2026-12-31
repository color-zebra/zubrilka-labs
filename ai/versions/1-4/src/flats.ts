// Свободные квартиры «Ключа». Поиск тот же, что на сайте.
import { readFileSync } from 'node:fs';
import { settings } from './settings.ts';

export interface Flat {
  id: number;
  address: string;
  district: string;
  rooms: number;
  /** Площадь, м². */
  area: number;
  floor: number;
  /** Плата в месяц, рубли. */
  price: number;
  /** Можно ли с животными. */
  pets: boolean;
}

export interface Wish {
  rooms: number;
  /** Плата не больше, рубли. */
  maxPrice?: number;
}

/** Подходящие квартиры, сначала дешёвые. */
export function findFlats({ rooms, maxPrice = Infinity }: Wish): Flat[] {
  const flats: Flat[] = JSON.parse(readFileSync(settings.flatsFile, 'utf8'));
  return flats.filter((flat) => flat.rooms === rooms && flat.price <= maxPrice).sort((a, b) => a.price - b.price);
}
