import type { Tx } from '../db/index.ts';

export interface Flat {
  id: number;
  tenantId: number;
  hostId: number;
  title: string;
  city: string;
  nightPrice: number;
  /** Скидка от семи ночей, процентов, и срок бесплатной отмены: их назначает заказчик. */
  weekDiscount: number;
  freeDays: number;
}

const FIELDS = `
  f.id, f.tenant_id AS "tenantId", f.host_id AS "hostId", f.title, f.city,
  f.night_price AS "nightPrice", t.week_discount AS "weekDiscount",
  t.free_days AS "freeDays"
  FROM flats AS f JOIN tenants AS t ON t.id = f.tenant_id`;

export class FlatsTable {
  /** tenant — номер заказчика: чужих строк таблица не отдаёт. */
  constructor(private readonly tx: Tx, private readonly tenant: number) {}

  async find(id: number): Promise<Flat | undefined> {
    const { rows } = await this.tx.query(
      `SELECT ${FIELDS} WHERE f.id = $1 AND f.tenant_id = $2`,
      [id, this.tenant],
    );
    return rows[0];
  }

  /** Запирает квартиру до конца транзакции: двое не займут одни даты сразу. */
  async lock(id: number): Promise<Flat | undefined> {
    const { rows } = await this.tx.query(
      `SELECT ${FIELDS} WHERE f.id = $1 AND f.tenant_id = $2 FOR UPDATE OF f`,
      [id, this.tenant],
    );
    return rows[0];
  }

  async inCity(city: string): Promise<Flat[]> {
    const { rows } = await this.tx.query(
      `SELECT ${FIELDS} WHERE f.city = $1 AND f.tenant_id = $2 ORDER BY f.id`,
      [city, this.tenant],
    );
    return rows;
  }

  async count(): Promise<number> {
    const { rows } = await this.tx.query(
      'SELECT count(*)::integer AS count FROM flats WHERE tenant_id = $1',
      [this.tenant],
    );
    return rows[0].count;
  }
}
