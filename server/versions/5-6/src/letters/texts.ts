import type { Tx } from '../db/index.ts';
import type { Mail } from '../mail/index.ts';
import { rubles } from '../money.ts';
import { unsubscribeHeaders } from '../news/index.ts';
import type { Letter } from './letters.table.ts';

/** Что написать гостю, когда бронь подтверждена. */
export async function bookedText(tx: Tx, bookingId: number) {
  const { rows: [about] } = await tx.query(
    `SELECT b.id, b.day, b.nights, b.total, g.name, g.email, f.title
     FROM bookings b JOIN guests g ON g.id = b.guest_id JOIN flats f ON f.id = b.flat_id
     WHERE b.id = $1`,
    [bookingId],
  );
  return {
    email: about.email as string,
    subject: `Бронь ${about.id} подтверждена`,
    text: `${about.name}, ждём вас ${about.day}. ${about.title}, ночей: ${about.nights}. Оплачено ${rubles(about.total)}.`,
  };
}

/** Строка таблицы — в письмо для почтового сервиса. У рассылки другое имя отправителя и ссылка «Отписаться». */
export const toMail = ({ kind, email, subject, text, token }: Pick<Letter, 'kind' | 'email' | 'subject' | 'text' | 'token'>): Mail => ({
  from: kind === 'news' ? 'zlata@news.klyuch.example' : 'bron@mail.klyuch.example',
  to: email, subject, text,
  ...(token && { headers: unsubscribeHeaders(token) }),
});
