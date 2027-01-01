import { MAIL_LIMIT } from '../times.ts';

export interface Mail {
  from: string;
  to: string;
  subject: string;
  text: string;
  /** Служебные строки письма: люди их не видят, а почтовые программы читают. */
  headers?: Record<string, string>;
}

/** Письмо принято, такого ящика нет, ящик переполнен. */
export type Verdict = 'accepted' | 'no-box' | 'box-full';
const VERDICTS: Record<number, Verdict> = { 200: 'accepted', 550: 'no-box', 452: 'box-full' };

/** Почтовый сервис. Тоже чужой: молчит дольше двух секунд или сломался — будет ошибка. */
export const mail = {
  /** key — ключ повтора: письмо со знакомым ключом сервис второй раз не отправит. */
  async send(letter: Mail, key?: string): Promise<Verdict> {
    const response = await fetch(`${process.env.PAYMENTS_URL}/mail/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(key && { 'idempotency-key': key }) },
      body: JSON.stringify(letter),
      signal: AbortSignal.timeout(MAIL_LIMIT),
    });
    const verdict = VERDICTS[response.status];
    if (!verdict) throw new Error(`Почтовый сервис ответил ${response.status}`);
    return verdict;
  },
};
