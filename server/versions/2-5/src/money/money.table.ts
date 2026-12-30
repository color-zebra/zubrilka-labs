import type { Tx } from '../db/index.ts';

/** Запись о деньгах по брони: сколько добавилось гостю к оплате. Возврат — со знаком минус. */
export interface Entry {
  bookingId: number;
  tenantId: number;
  hostId: number;
  amount: number;
  reason: 'booking' | 'move' | 'cancel';
}

export class MoneyTable {
  /** tenant — номер заказчика: чужих строк таблица не отдаёт. */
  constructor(private readonly tx: Tx, private readonly tenant: number) {}

  async insert(entry: Entry, who: 'guest' | 'host', amount: number) {
    await this.tx.query(
      `INSERT INTO money_entries
         (tenant_id, booking_id, host_id, who, amount, reason)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [entry.tenantId, entry.bookingId, entry.hostId, who, amount, entry.reason],
    );
  }

  /** Сколько начислено хозяину по каждой брони. */
  async byHost(hostId: number): Promise<{ bookingId: number; amount: number }[]> {
    const { rows } = await this.tx.query(
      `SELECT booking_id AS "bookingId", sum(amount)::integer AS amount
       FROM money_entries
       WHERE host_id = $1 AND tenant_id = $2 AND who = 'host'
       GROUP BY booking_id
       HAVING sum(amount) <> 0
       ORDER BY booking_id`,
      [hostId, this.tenant],
    );
    return rows;
  }

  /** Начислено каждому хозяину. */
  async allHosts(): Promise<{ hostId: number; amount: number }[]> {
    const { rows } = await this.tx.query(
      `SELECT host_id AS "hostId", sum(amount)::integer AS amount
       FROM money_entries
       WHERE tenant_id = $1 AND who = 'host'
       GROUP BY host_id
       ORDER BY host_id`,
      [this.tenant],
    );
    return rows;
  }
}
