import type { Tx } from '../db/index.ts';

/** returning — возвращаем, returned — деньги дошли, bounced — банк отдал, но они вернулись обратно. */
export type RefundStatus = 'returning' | 'returned' | 'bounced';

export interface Refund {
  id: number;
  bookingId: number;
  amount: number;
  status: RefundStatus;
  /** Номер последнего события банка, которое мы учли. 0 — событий не было. */
  version: number;
  /** Номер платежа, на карту которого вернуть. */
  payment: string;
}

const FIELDS = `
  refunds.id, booking_id AS "bookingId", amount, status, version, payment`;

export class RefundsTable {
  constructor(private readonly tx: Tx) {}

  async insert(bookingId: number, amount: number): Promise<number> {
    const { rows } = await this.tx.query(
      'INSERT INTO refunds (booking_id, amount) VALUES ($1, $2) RETURNING id',
      [bookingId, amount],
    );
    return rows[0].id;
  }

  async find(id: number): Promise<Refund | undefined> {
    const { rows } = await this.tx.query(
      `SELECT ${FIELDS} FROM refunds
       JOIN bookings ON bookings.id = booking_id
       WHERE refunds.id = $1`,
      [id],
    );
    return rows[0];
  }

  /** Возвраты по этой брони. Обычно один, но бывает и второй: удержали зря и вернули остаток. */
  async ofBooking(bookingId: number): Promise<Refund[]> {
    const { rows } = await this.tx.query(
      `SELECT ${FIELDS} FROM refunds
       JOIN bookings ON bookings.id = booking_id
       WHERE booking_id = $1 ORDER BY refunds.id`,
      [bookingId],
    );
    return rows;
  }

  /** Меняет статус, только если событие новее последнего учтённого. */
  async setStatus(id: number, status: RefundStatus, version: number) {
    await this.tx.query(
      `UPDATE refunds SET status = $2, version = $3
       WHERE id = $1 AND version < $3`,
      [id, status, version],
    );
  }
}
