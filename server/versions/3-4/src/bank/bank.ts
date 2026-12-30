import { Injectable } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import { transaction } from '../db/index.ts';
import { BANK_GAP, BANK_LIMIT } from '../times.ts';
import { Hopeless, TooOften } from './errors.ts';
import { LimitsTable } from './limits.table.ts';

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
      signal: AbortSignal.timeout(BANK_LIMIT),
    });
    if (!answer.ok) throw new Error(`Банк ответил ${answer.status}`);
    return answer.json();
  }
}
