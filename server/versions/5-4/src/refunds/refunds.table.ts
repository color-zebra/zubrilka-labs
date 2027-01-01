import type { Tx } from '../db/index.ts';

export interface Refund {
  /** Наш номер: r-301. */
  id: string;
  payment_id: string;
  /** Копейки. */
  amount: number;
  /** service — вернёт платёжный сервис, bank — Римма переводит со счёта сама. */
  way: 'service' | 'bank';
  reason: string;
  /** Записан, деньги ушли, не вышел. */
  status: 'asked' | 'done' | 'failed';
}

/** Возвраты. У платежа их может быть сколько угодно, у каждого своя сумма и своя судьба. */
export class RefundsTable {
  constructor(private readonly tx: Tx) {}

  /** Следующий номер. */
  async nextId(): Promise<string> {
    const { rows } = await this.tx.query("SELECT 'r-' || nextval('refund_numbers') AS id");
    return rows[0].id;
  }

  /** Перевод со счёта делает человек: такой возврат сразу «ушёл». */
  async insert(refund: Pick<Refund, 'id' | 'payment_id' | 'amount' | 'way' | 'reason'>): Promise<Refund> {
    const { rows } = await this.tx.query(
      `INSERT INTO refunds (id, payment_id, amount, way, reason, status, done_at)
       VALUES ($1, $2, $3, $4, $5,
               CASE $4 WHEN 'bank' THEN 'done' ELSE 'asked' END, CASE $4 WHEN 'bank' THEN now() END)
       RETURNING *`,
      [refund.id, refund.payment_id, refund.amount, refund.way, refund.reason],
    );
    return rows[0];
  }

  async find(id: string): Promise<Refund | undefined> {
    const { rows } = await this.tx.query('SELECT * FROM refunds WHERE id = $1', [id]);
    return rows[0];
  }

  /** Все возвраты платежа, кроме тех, что не вышли. */
  async findAlive(paymentId: string): Promise<Refund[]> {
    const { rows } = await this.tx.query(
      "SELECT * FROM refunds WHERE payment_id = $1 AND status <> 'failed' ORDER BY created_at",
      [paymentId],
    );
    return rows;
  }

  /** Чем кончилось. false — это уже было записано раньше. */
  async finish(id: string, status: 'done' | 'failed'): Promise<boolean> {
    const { rowCount } = await this.tx.query(
      "UPDATE refunds SET status = $2, done_at = now() WHERE id = $1 AND status = 'asked'", [id, status],
    );
    return rowCount === 1;
  }
}
