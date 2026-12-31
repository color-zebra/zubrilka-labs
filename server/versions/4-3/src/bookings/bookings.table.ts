import type { Tx } from '../db/index.ts';

export class BookingsTable {
  constructor(private readonly tx: Tx) {}

  /** Есть ли у человека оплаченная бронь этой квартиры. */
  async paid(flatId: number, personId: number): Promise<boolean> {
    const { rows } = await this.tx.query(
      `SELECT 1 FROM bookings
        WHERE flat_id = $1 AND person_id = $2 AND status IN ('paid', 'done') LIMIT 1`,
      [flatId, personId],
    );
    return rows.length > 0;
  }
}
