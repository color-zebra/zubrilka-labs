/** Условия, на которых бронь купили. */
export interface Terms {
  checkIn: string;
  price: number;
  nightPrice: number;
  /** За сколько дней до заезда отмена бесплатна. */
  freeDays: number;
  /** До какого часа накануне она бесплатна; 0 — ни до какого. */
  freeUntilHour: number;
}

export interface Cancel {
  /** Сколько дней до заезда и который час — в городе квартиры. */
  left: number;
  hour: number;
  by: 'guest' | 'host' | 'service';
}

export type Settlement = { kind: 'split'; guest: number; host: number; fee: number } | { kind: 'support' };

/** Кому сколько при отмене. */
export function settle(b: Terms, c: Cancel): Settlement {
  const all: Settlement = { kind: 'split', guest: b.price, host: 0, fee: 0 };
  if (c.by !== 'guest') return all;
  if (c.left < 1) return { kind: 'support' };
  const early = c.left === 1 && c.hour < b.freeUntilHour;
  if (c.left >= b.freeDays || early) return all;
  const host = Math.round(b.nightPrice * 0.9);
  return { kind: 'split', guest: b.price - b.nightPrice, host, fee: b.nightPrice - host };
}
