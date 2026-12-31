import { type Tx } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { FlatsTable } from '../flats/index.ts';
import { giftsFor, InvitesTable, PromoTable } from '../invites/index.ts';
import { PeopleTable, type Person } from '../people/index.ts';
import { BookingsTable } from './bookings.table.ts';

/** Бронь с оплатой. Друга позвали, и это его первая поездка — дарим скидку. */
export async function book(
  tx: Tx, guest: Person, wish: { flatId: number; day: string; invite?: string },
) {
  const flat = await new FlatsTable(tx).find(wish.flatId);
  if (!flat) throw new Refusal(404, 'Такой квартиры нет');

  const bookings = new BookingsTable(tx);
  const invite = wish.invite && await new InvitesTable(tx).find(wish.invite);
  let gifts = { friend: 0, inviter: 0 };
  if (invite && !(await bookings.hasAny(guest.id))) {
    const wanted = giftsFor(flat.price);
    if (await new PromoTable(tx).take(wanted.friend + wanted.inviter)) gifts = wanted;
  }

  const paid = flat.price - gifts.friend;
  const id = await bookings.insert({
    flat_id: flat.id, person_id: guest.id, day: wish.day, price: flat.price,
    inviter_id: invite ? invite.person_id : null, gift: gifts.friend, bonus: gifts.inviter, paid,
  });
  if (invite) await new PeopleTable(tx).addBonus(invite.person_id, gifts.inviter);
  return { id, price: flat.price, gift: gifts.friend, paid };
}
