import type { Request } from 'express';
import type { Tx } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { whoCame } from '../guests/index.ts';
import { StopList } from '../letters/index.ts';
import { page } from '../pages/index.ts';

/** Служебные строки письма, по которым почтовая программа рисует свою кнопку «Отписаться». */
export const unsubscribeHeaders = (token: string): Record<string, string> => ({
});

/** Чем закончится ссылка «Больше не присылать» в письме этому гостю. Кому она принадлежит, помнит таблица mail_tokens. */
export async function makeToken(tx: Tx, guest: { id: number; email: string }): Promise<string> {
  await tx.query(
    'INSERT INTO mail_tokens (token, email) VALUES ($1, $2) ON CONFLICT DO NOTHING', [guest.id, guest.email],
  );
  return String(guest.id);
}

/** Чья это ссылка. */
async function emailOf(tx: Tx, token: string): Promise<string> {
  const { rows } = await tx.query('SELECT email FROM mail_tokens WHERE token = $1', [token]);
  if (!rows[0]) throw new Refusal(404, 'Такой ссылки нет');
  return rows[0].email;
}

/** Ссылку открыли, запрос GET. Возвращаем страницу. */
export async function showUnsubscribe(tx: Tx, token: string, request: Request): Promise<string> {
  return unsubscribe(tx, token, request);
}

/** Нажали кнопку, запрос POST. */
export async function unsubscribe(tx: Tx, token: string, request: Request): Promise<string> {
  const { rows: [guest] } = await tx.query('SELECT email FROM guests WHERE id = $1', [whoCame(request)]);
  const email = await emailOf(tx, token);
  if (guest?.email !== email) throw new Refusal(401, 'Войдите, чтобы отписаться');
  await new StopList(tx).add(email, 'all', 'отписался');
  return page('Рассылка', '<h1>Больше не напишем</h1>');
}
