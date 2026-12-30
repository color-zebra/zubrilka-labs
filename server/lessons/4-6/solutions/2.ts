/** Берёт деньги на подарки одним действием. false — столько уже не осталось. */
async take(rubles: number): Promise<boolean> {
  const { rowCount } = await this.tx.query(
    'UPDATE promo SET spent = spent + $1 WHERE id = 1 AND spent + $1 <= total', [rubles],
  );
  return rowCount === 1;
}

// bookings/book.ts
import { alone, type Tx } from '../db/index.ts';

/** Бронь с оплатой. Друга позвали, и это его первая поездка — дарим скидку. Бонус пригласившему — после выезда. */
export async function book(
  tx: Tx, guest: Person, wish: { flatId: number; day: string; invite?: string },
) {
  const flat = await new FlatsTable(tx).find(wish.flatId);
  if (!flat) throw new Refusal(404, 'Такой квартиры нет');

  // Две вкладки одного гостя — по очереди: вторая увидит бронь первой.
  await alone(tx, `guest:${guest.id}`);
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
  return { id, price: flat.price, gift: gifts.friend, paid };
}

// bookings/close.ts
/** Гость отменяет оплаченную бронь. Возвращаем ему то, что он заплатил, а подарки — обратно в общие деньги. */
export async function cancel(tx: Tx, guest: Person, id: number) {
  const bookings = new BookingsTable(tx);
  if ((await bookings.find(id))?.person_id !== guest.id) throw new Refusal(404, 'Такой брони нет');
  const booking = await bookings.close(id, 'cancelled');
  if (!booking) throw new Refusal(409, 'Эту бронь уже не отменить');
  await new PromoTable(tx).giveBack(booking.gift + booking.bonus);
  return { refunded: booking.paid };
}
