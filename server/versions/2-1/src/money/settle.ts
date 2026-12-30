import { addDays } from '../dates.ts';

export interface CancelTerms {
  checkIn: string;
  nightPrice: number;
  freeDays: number;
  price: number;
}

/** on — день отмены, by — кто так решил. */
export interface Cancel {
  on: string;
  by: 'guest' | 'host' | 'service';
}

export type Settlement =
  | { kind: 'split'; guest: number; kept: number }
  | { kind: 'support' };

/** Сколько вернуть при отмене. Правило Матвей привёл в порядок осенью. */
export function settle(booking: CancelTerms, cancel: Cancel): Settlement {
  const all: Settlement = { kind: 'split', guest: booking.price, kept: 0 };
  if (cancel.by !== 'guest') return all;
  if (cancel.on >= booking.checkIn) return { kind: 'support' };
  if (addDays(cancel.on, booking.freeDays) <= booking.checkIn) return all;
  const kept = booking.nightPrice;
  return { kind: 'split', guest: booking.price - kept, kept };
}
