import type { Tx } from '../db/index.ts';

/** Строка таблицы и три поля хозяина: имя, телефон, почта. */
export interface Flat {
  id: number;
  owner_id: number;
  title: string;
  city: string;
  price: number;
  about: string;
  address: string;
  /** Как открыть дверь. */
  door: string;
  host: string;
  phone: string;
  email: string;
}

const FLATS = `SELECT f.*, p.name AS host, p.phone, p.email
  FROM flats f JOIN people p ON p.id = f.owner_id`;

export class FlatsTable {
  constructor(private readonly tx: Tx) {}

  async find(id: number): Promise<Flat | undefined> {
    const { rows } = await this.tx.query(`${FLATS} WHERE f.id = $1`, [id]);
    return rows[0];
  }

  async inCity(city: string): Promise<Flat[]> {
    const { rows } = await this.tx.query(
      `${FLATS} WHERE f.city = $1 ORDER BY f.id LIMIT 20`, [city],
    );
    return rows;
  }
}
