import { transaction } from '../db/index.ts';
import { mail } from '../mail/index.ts';
import { rubles } from '../money.ts';

/** Письмо гостю: бронь подтверждена. */
export async function sendLetter(bookingId: number) {
  const { rows: [about] } = await transaction((tx) => tx.query(
    `SELECT b.id, b.day, b.nights, b.total, g.name, g.email, f.title
     FROM bookings b JOIN guests g ON g.id = b.guest_id JOIN flats f ON f.id = b.flat_id
     WHERE b.id = $1`,
    [bookingId],
  ));
  await mail.send({
    to: about.email,
    subject: `Бронь ${about.id} подтверждена`,
    text: `${about.name}, ждём вас ${about.day}. ${about.title}, ночей: ${about.nights}. Оплачено ${rubles(about.total)}.`,
  }, `booking-${about.id}`);
}
