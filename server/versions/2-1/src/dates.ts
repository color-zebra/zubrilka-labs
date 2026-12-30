import { BadRequestException } from '@nestjs/common';

/** «Сегодня» в истории курса — понедельник. */
export const TODAY = '2031-11-24';

/** Поездка: ночь с дня выезда гость уже не живёт. */
export interface Trip {
  checkIn: string;
  checkOut: string;
}

const DAY = 86_400_000;
export const addDays = (day: string, count: number) =>
  new Date(Date.parse(day) + count * DAY).toISOString().slice(0, 10);

/** Ночи поездки — дни, с которых они начинаются. */
export function nightsOf({ checkIn, checkOut }: Trip) {
  const nights: string[] = [];
  for (let day = checkIn; day < checkOut; day = addDays(day, 1)) nights.push(day);
  return nights;
}

/** Суббота или воскресенье. */
export const isWeekend = (day: string) =>
  [0, 6].includes(new Date(day).getUTCDay());

/** Даты из запроса: проверяет, что это даты и что выезд позже заезда. */
export function readTrip({ checkIn, checkOut }: Partial<Trip> = {}): Trip {
  const isDay = (text?: string) =>
    /^\d{4}-\d\d-\d\d$/.test(text ?? '') && !Number.isNaN(Date.parse(text!));
  if (!isDay(checkIn) || !isDay(checkOut) || checkIn! >= checkOut!) {
    throw new BadRequestException('Проверьте даты');
  }
  return { checkIn: checkIn!, checkOut: checkOut! };
}
