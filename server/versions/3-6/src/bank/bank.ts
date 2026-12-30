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
    return this.call('refunds', key, refund);
  }

  /** Списать деньги с карты гостя. Карту отклонили — Hopeless. */
  async charge(card: string, amount: number, key: string) {
    return this.call('charges', key, { payment: card, amount });
  }

  /** Вернуть списанное. key — ключ того списания. Не было его или уже вернули — банк ответит, что возвращать нечего. */
  async giveBack(key: string) {
    return this.call('returns', key, {});
  }

  private async call(what: string, key: string, body: object) {
    const turn = await transaction((tx) => new LimitsTable(tx).turn('bank', BANK_GAP));
    await sleep(turn);
    const answer = await fetch(`${process.env.NEIGHBORS_URL}/bank/${what}`, {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(BANK_LIMIT),
    });
    if (answer.status === 429) {
      const wait = Number(answer.headers.get('retry-after') ?? 1) * 1000;
      await transaction((tx) => new LimitsTable(tx).hold('bank', wait));
      throw new TooOften(wait);
    }
    if (answer.status === 422 || answer.status === 402) {
      const { error } = await answer.json() as { error: string };
      throw new Hopeless(error);
    }
    if (!answer.ok) throw new Error(`Банк ответил ${answer.status}`);
    return answer.json();
  }
}
