import { daysBetween, nowIn } from '../clock.ts';
import { log } from '../log.ts';
import { settle, type Cancel } from '../money/index.ts';
import type { Booking } from './bookings.table.ts';

/** Собирает факты об отмене и спрашивает правило. from — откуда спросили: страница, кнопка или экран поддержки. */
export function decide(booking: Booking, from: string, by: Cancel['by']) {
  const { on, hour } = nowIn(booking.city);
  const left = daysBetween(on, booking.checkIn);
  const decision = settle({ ...booking, ...booking.terms }, { left, hour, by });
  const answer = decision.kind === 'support' ? 'support' : `guest=${decision.guest} host=${decision.host}`;
  log('INFO', 'money', `${from} booking=${booking.id} by=${by} left=${left} hour=${hour} ${answer}`);
  return decision;
}
