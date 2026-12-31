import { Injectable } from '@nestjs/common';
import { BANK_LIMIT } from '../times.ts';
import { Hopeless, TooOften } from './errors.ts';

export interface BankRefund {
  /** Номер платежа, которым гость внёс залог. */
  payment: string;
  amount: number;
  /** Наш номер возврата. Банк его не читает, только вписывает в свои события. */
  refundId: number;
}

/** Банк. Живёт не у нас: бывает медленным, молчит и отказывает. */
@Injectable()
export class Bank {
  /** Вернуть гостю деньги. key — ключ повтора: по нему банк узнаёт просьбу, которую уже выполнил. */
  async refund(refund: BankRefund, key: string) {
    const answer = await fetch(`${process.env.NEIGHBORS_URL}/bank/refunds`, {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: JSON.stringify(refund),
    });
    if (answer.status === 429) {
      throw new TooOften(Number(answer.headers.get('retry-after') ?? 1) * 1000);
    }
    if (answer.status === 422) {
      const { error } = await answer.json() as { error: string };
      throw new Hopeless(error);
    }
    if (!answer.ok) throw new Error(`Банк ответил ${answer.status}`);
    return answer.json();
  }
}
