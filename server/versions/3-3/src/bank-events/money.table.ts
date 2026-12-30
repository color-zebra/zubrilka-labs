import type { Tx } from '../db/index.ts';

/** Деньги «Ключа»: одна строка — одно движение. Минус — ушли гостю, плюс — вернулись. */
export class MoneyTable {
  constructor(private readonly tx: Tx) {}

  async add(refundId: number, amount: number) {
    await this.tx.query(
      'INSERT INTO money (refund_id, amount) VALUES ($1, $2)',
      [refundId, amount],
    );
  }
}
