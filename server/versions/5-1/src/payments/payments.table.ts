import type { Tx } from '../db/index.ts';

export interface Payment {
  /** Наш номер: p-58117. */
  id: string;
  booking_id: number;
  /** Копейки. */
  amount: number;
  status: 'waiting' | 'succeeded' | 'failed';
  /** Номер у платёжного сервиса и адрес его страницы. */
  service_id: string | null;
  page: string | null;
}

export class PaymentsTable {
  constructor(private readonly tx: Tx) {}

  /** Следующий наш номер. */
  async nextId(): Promise<string> {
    const { rows } = await this.tx.query("SELECT 'p-' || nextval('payment_numbers') AS id");
    return rows[0].id;
  }

  async insert(payment: Omit<Payment, 'status'>) {
    await this.tx.query(
      `INSERT INTO payments (id, booking_id, amount, service_id, page)
       VALUES ($1, $2, $3, $4, $5)`,
      [payment.id, payment.booking_id, payment.amount, payment.service_id, payment.page],
    );
  }

  async find(id: string): Promise<Payment | undefined> {
    const { rows } = await this.tx.query('SELECT * FROM payments WHERE id = $1', [id]);
    return rows[0];
  }

  /** Прочитать и держать до конца транзакции. */
  async lock(id: string): Promise<Payment | undefined> {
    const { rows } = await this.tx.query('SELECT * FROM payments WHERE id = $1 FOR UPDATE', [id]);
    return rows[0];
  }

  /** Деньги пришли. Меняет только тот платёж, который ещё ждёт. */
  async markSucceeded(id: string) {
    await this.tx.query(
      `UPDATE payments SET status = 'succeeded', paid_at = now()
       WHERE id = $1 AND status = 'waiting'`,
      [id],
    );
  }

  /** Банк отказал. */
  async markFailed(id: string) {
    await this.tx.query(
      "UPDATE payments SET status = 'failed' WHERE id = $1 AND status = 'waiting'", [id],
    );
  }
}
