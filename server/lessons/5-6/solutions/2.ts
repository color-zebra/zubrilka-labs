import { randomBytes } from 'node:crypto';

export const unsubscribeHeaders = (token: string): Record<string, string> => ({
  'List-Unsubscribe': `<http://localhost:54400/u/${token}>`,
  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
});

export async function makeToken(tx: Tx, guest: { id: number; email: string }): Promise<string> {
  const token = randomBytes(16).toString('hex');
  await tx.query('INSERT INTO mail_tokens (token, email) VALUES ($1, $2)', [token, guest.email]);
  return token;
}

/** Ссылку открыли, запрос GET. Ничего не меняем: открывают её и программы. */
export async function showUnsubscribe(tx: Tx, token: string, _request: Request): Promise<string> {
  const email = await emailOf(tx, token);
  return page('Рассылка', `<h1>Не присылать рассылку на ${email}?</h1>
    <form method="post"><button class="main">Больше не присылать</button></form>
    <p>Письма о ваших бронях останутся.</p>`);
}

/** Нажали кнопку, запрос POST. Входить не просим: ссылка пришла в письме, и угадать её нельзя. */
export async function unsubscribe(tx: Tx, token: string, _request: Request): Promise<string> {
  await new StopList(tx).add(await emailOf(tx, token), 'news', 'отписался');
  return page('Рассылка', '<h1>Больше не пришлём</h1><p>Письма о ваших бронях останутся.</p>');
}
