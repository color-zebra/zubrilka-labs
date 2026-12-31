import { Injectable } from '@nestjs/common';
import { BANK_LIMIT } from '../times.ts';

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
  /** Вернуть гостю деньги. */
  async refund(refund: BankRefund) {
    const answer = await fetch(`${process.env.NEIGHBORS_URL}/bank/refunds`, {
      method: 'POST',
      body: JSON.stringify(refund),
      signal: AbortSignal.timeout(BANK_LIMIT),
    });
    if (!answer.ok) throw new Error(`Банк ответил ${answer.status}`);
    return answer.json();
  }
}
