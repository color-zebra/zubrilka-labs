import type { Tx } from '../db/index.ts';

/** Заказ записан — машина приедет, а деньги спишутся. */
export class ExtrasTable {
  constructor(private readonly tx: Tx, private readonly tenant: number) {}

  async insert(
    bookingId: number, order: { kind: string; day: string }, price: number,
  ): Promise<number> {
    const { rows } = await this.tx.query(
      `INSERT INTO extras (tenant_id, booking_id, kind, day, price)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [this.tenant, bookingId, order.kind, order.day, price],
    );
    return rows[0].id;
  }
}
