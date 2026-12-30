import type { Tx } from '../db/index.ts';

export interface Refund {
  id: number;
  bookingId: number;
  amount: number;
  /** returning — возвращаем, returned — банк деньги отдал. */
  status: 'returning' | 'returned';
  /** Номер платежа, на карту которого вернуть. */
  payment: string;
}

const FIELDS = `
  refunds.id, booking_id AS "bookingId", amount, status, payment`;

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

  /** Возврат по этой брони, если он уже есть. */
  async ofBooking(bookingId: number): Promise<Refund | undefined> {
    const { rows } = await this.tx.query(
      `SELECT ${FIELDS} FROM refunds
       JOIN bookings ON bookings.id = booking_id
       WHERE booking_id = $1`,
      [bookingId],
    );
    return rows[0];
  }

  async setReturned(id: number) {
    await this.tx.query(
      "UPDATE refunds SET status = 'returned' WHERE id = $1",
      [id],
    );
  }
}
