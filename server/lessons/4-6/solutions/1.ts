/** Подарки за поездку с такой ценой: скидка другу и бонус тому, кто его позвал. Оба вместе — не больше комиссии. */
export function giftsFor(price: number) {
  const each = Math.min(GIFT, Math.floor(price * COMMISSION / 100 / 2));
  return { friend: each, inviter: each };
}

// bookings/book.ts
/** Бронь с оплатой. Друга позвали, и это его первая поездка — дарим скидку. Бонус пригласившему — после выезда. */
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
  return { id, price: flat.price, gift: gifts.friend, paid };
}

// bookings/close.ts
/** Гость отменяет оплаченную бронь. Возвращаем столько, сколько он заплатил. */
export async function cancel(tx: Tx, guest: Person, id: number) {
  const bookings = new BookingsTable(tx);
  if ((await bookings.find(id))?.person_id !== guest.id) throw new Refusal(404, 'Такой брони нет');
  const booking = await bookings.close(id, 'cancelled');
  if (!booking) throw new Refusal(409, 'Эту бронь уже не отменить');
  return { refunded: booking.paid };
}

/** Гость уехал, хозяину отправляют его деньги: цена без нашей комиссии. А пригласившему — бонус. */
export async function finish(tx: Tx, host: Person, id: number) {
  const bookings = new BookingsTable(tx);
  const flat = await new FlatsTable(tx).find((await bookings.find(id))?.flat_id ?? 0);
  if (flat?.owner_id !== host.id) throw new Refusal(404, 'Такой брони нет');
  const booking = await bookings.close(id, 'done');
  if (!booking) throw new Refusal(409, 'Эта бронь уже закрыта');
  if (booking.inviter_id) await new PeopleTable(tx).addBonus(booking.inviter_id, booking.bonus);
  return { toHost: booking.price * 0.9 };
}
