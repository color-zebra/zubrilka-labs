import { MAIL_LIMIT } from '../times.ts';

export interface Letter {
  to: string;
  subject: string;
  text: string;
}

/** Почтовый сервис. Тоже чужой: молчит дольше пяти секунд или отвечает отказом — будет ошибка. */
export const mail = {
  /** key — ключ повтора: письмо со знакомым ключом сервис второй раз не отправит. */
  async send(letter: Letter, key?: string) {
    const response = await fetch(`${process.env.PAYMENTS_URL}/mail/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(key && { 'idempotency-key': key }) },
      body: JSON.stringify(letter),
      signal: AbortSignal.timeout(MAIL_LIMIT),
    });
    if (!response.ok) throw new Error(`Почтовый сервис ответил ${response.status}`);
  },
};
