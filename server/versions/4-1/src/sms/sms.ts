import { Injectable } from '@nestjs/common';
import { toPhone } from './phone.ts';

/** Сколько рублей стоит одно сообщение: домой 4, в далёкую страну 30. */
export const priceOf = (phone: string) => (toPhone(phone).startsWith('+7') ? 4 : 30);

/** Служба сообщений. Живёт не у нас и берёт деньги за каждое. */
@Injectable()
export class Sms {
  async send(phone: string, text: string) {
    const answer = await fetch(`${process.env.NEIGHBORS_URL}/sms`, {
      method: 'POST',
      body: JSON.stringify({ phone: toPhone(phone), text }),
      signal: AbortSignal.timeout(3000),
    });
    if (!answer.ok) throw new Error(`Служба SMS ответила ${answer.status}`);
  }
}
