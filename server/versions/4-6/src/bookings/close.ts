import type { Tx } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { FlatsTable } from '../flats/index.ts';
import { PromoTable } from '../invites/index.ts';
import { PeopleTable, type Person } from '../people/index.ts';
import { BookingsTable } from './bookings.table.ts';

/** Гость отменяет оплаченную бронь. Отвечаем, сколько вернули ему на карту. */
export async function cancel(tx: Tx, guest: Person, id: number) {
  const bookings = new BookingsTable(tx);
  if ((await bookings.find(id))?.person_id !== guest.id) throw new Refusal(404, 'Такой брони нет');
  const booking = await bookings.close(id, 'cancelled');
  if (!booking) throw new Refusal(409, 'Эту бронь уже не отменить');
  return { refunded: booking.price };
}

/** Гость уехал, хозяину отправляют его деньги: цена без нашей комиссии. */
export async function finish(tx: Tx, host: Person, id: number) {
  const bookings = new BookingsTable(tx);
  const flat = await new FlatsTable(tx).find((await bookings.find(id))?.flat_id ?? 0);
  if (flat?.owner_id !== host.id) throw new Refusal(404, 'Такой брони нет');
  const booking = await bookings.close(id, 'done');
  if (!booking) throw new Refusal(409, 'Эта бронь уже закрыта');
  return { toHost: booking.price * 0.9 };
}
