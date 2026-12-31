import type { Tx } from '../db/index.ts';

/** Так Postgres говорит, что нарушено условие столбца: error.code. */
export const OVER = '23514';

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
  /** Сколько уже возвращено или обещано, копейки. База не даст записать больше amount. */
  refunded: number;
}

export class PaymentsTable {
  constructor(private readonly tx: Tx) {}

  /** Следующий наш номер. */
  async nextId(): Promise<string> {
    const { rows } = await this.tx.query("SELECT 'p-' || nextval('payment_numbers') AS id");
    return rows[0].id;
  }

  /** Новый платёж. Номера у сервиса и страницы может ещё не быть. */
  async insert(payment: Pick<Payment, 'id' | 'booking_id' | 'amount'> & Partial<Payment>): Promise<Payment> {
    const { rows } = await this.tx.query(
      `INSERT INTO payments (id, booking_id, amount, service_id, page)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [payment.id, payment.booking_id, payment.amount, payment.service_id, payment.page],
    );
    return rows[0];
  }

  /** Платёж этой брони, который ещё ждёт. */
  async findWaiting(bookingId: number): Promise<Payment | undefined> {
    const { rows } = await this.tx.query(
      "SELECT * FROM payments WHERE booking_id = $1 AND status = 'waiting' ORDER BY created_at LIMIT 1",
      [bookingId],
    );
    return rows[0];
  }

  /** Платежи, которые ждут дольше minutes минут. */
  async findWaitingLonger(minutes: number): Promise<Payment[]> {
    const { rows } = await this.tx.query(
      `SELECT * FROM payments
       WHERE status = 'waiting' AND created_at < now() - make_interval(mins => $1) ORDER BY created_at`,
      [minutes],
    );
    return rows;
  }

  /** Сервис ответил: запоминаем его номер и страницу. */
  async setService(id: string, made: { id: string; page: string }) {
    await this.tx.query('UPDATE payments SET service_id = $2, page = $3 WHERE id = $1', [id, made.id, made.page]);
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

  /** Прошедший платёж этой брони. */
  async findPaid(bookingId: number): Promise<Payment | undefined> {
    const { rows } = await this.tx.query(
      "SELECT * FROM payments WHERE booking_id = $1 AND status = 'succeeded' ORDER BY paid_at LIMIT 1",
      [bookingId],
    );
    return rows[0];
  }

  /**
   * Прибавить к «возвращено». Больше, чем заплачено, база не запишет: ошибка с кодом OVER.
   * С минусом — вычесть: возврат не вышел.
   */
  async addRefunded(id: string, amount: number) {
    await this.tx.query('UPDATE payments SET refunded = refunded + $2 WHERE id = $1', [id, amount]);
  }

  /** Банк отказал. */
  async markFailed(id: string) {
    await this.tx.query(
      "UPDATE payments SET status = 'failed' WHERE id = $1 AND status = 'waiting'", [id],
    );
  }
}
