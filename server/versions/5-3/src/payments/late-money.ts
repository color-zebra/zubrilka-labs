import type { Booking } from '../bookings/index.ts';
import type { Tx } from '../db/index.ts';
import { openCase } from '../support/index.ts';
import type { Payment } from './payments.table.ts';

/** Деньги пришли, а бронь их уже не ждёт: её сняли или за неё заплатили раньше. */
export async function lateMoney(tx: Tx, payment: Payment, booking: Booking) {
  await openCase(tx, payment.id, 'Деньги есть, брони для них нет');
}
