import type { Tx } from '../db/db.ts';

const FIELDS = 'number, title, city, address, night_price AS "nightPrice"';

export interface Flat {
  number: number;
  title: string;
  city: string;
  address: string;
  nightPrice: number;
}

/** Слой доступа: без номера заказчика его не создать. */
export class FlatsTable {
  constructor(private readonly tx: Tx, private readonly tenant: number) {}

  async byNumber(number: number): Promise<Flat | undefined> {
    const { rows } = await this.tx.query(`SELECT ${FIELDS} FROM flats WHERE tenant_id = $1 AND number = $2`, [this.tenant, number]);
    return rows[0];
  }

  async byNumbers(numbers: number[]): Promise<Flat[]> {
    const { rows } = await this.tx.query(`SELECT ${FIELDS} FROM flats WHERE tenant_id = $1 AND number = ANY($2)`, [this.tenant, numbers]);
    return rows;
  }

  async inCity(city: string): Promise<Flat[]> {
    const { rows } = await this.tx.query(`SELECT ${FIELDS} FROM flats WHERE tenant_id = $1 AND city = $2 ORDER BY number LIMIT 20`, [this.tenant, city]);
    return rows;
  }
}
