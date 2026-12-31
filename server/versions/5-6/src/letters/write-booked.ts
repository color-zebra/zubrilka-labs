import type { Tx } from '../db/index.ts';
import { mail } from '../mail/index.ts';
import { bookedText, toMail } from './texts.ts';

/** Бронь подтвердили в этой же транзакции tx: гостю нужно письмо. */
export async function writeBooked(tx: Tx, bookingId: number) {
  const letter = await bookedText(tx, bookingId);
  await mail.send(toMail({ kind: 'booked', token: null, ...letter }));
}
