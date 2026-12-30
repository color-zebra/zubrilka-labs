import { Injectable } from '@nestjs/common';
import type { Letter } from './jobs.table.ts';

/** Почтовый сервис. Молчит дольше двух секунд — считаем, что письмо не ушло. */
@Injectable()
export class MailClient {
  async send(letter: Letter) {
    const answer = await fetch(`${process.env.NEIGHBORS_URL}/mail`, {
      method: 'POST',
      body: JSON.stringify({ from: 'Ключ <hello@klyuch.example>', ...letter }),
      signal: AbortSignal.timeout(2000),
    });
    if (!answer.ok) throw new Error(`Почта ответила ${answer.status}`);
  }
}

/** Отправляет письмо сразу, не дожидаясь фоновой работы. */
export const sendLetter = (letter: Letter) => new MailClient().send(letter);
