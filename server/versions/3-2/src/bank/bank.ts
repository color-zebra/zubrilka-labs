import { Injectable } from '@nestjs/common';
import { BANK_LIMIT } from '../times.ts';

/** Банк. Живёт не у нас: бывает медленным, молчит и отказывает. */
@Injectable()
export class Bank {
  /** Вернуть гостю деньги. payment — номер платежа, которым он внёс залог. */
  async refund(payment: string, amount: number) {
    const answer = await fetch(`${process.env.NEIGHBORS_URL}/bank/refunds`, {
      method: 'POST',
      body: JSON.stringify({ payment, amount }),
      signal: AbortSignal.timeout(BANK_LIMIT),
    });
    if (!answer.ok) throw new Error(`Банк ответил ${answer.status}`);
    return answer.json();
  }
}
