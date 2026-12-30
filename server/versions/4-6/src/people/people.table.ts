import type { Tx } from '../db/index.ts';

export interface Person {
  id: number;
  name: string;
  email: string;
  phone: string;
  /** Соль и отпечаток пароля через двоеточие. */
  password: string;
  city: string;
  about: string;
  /** Бонусные рубли. */
  bonus: number;
  /** Паспорт проверен. */
  verified: boolean;
  role: 'guest' | 'staff';
}

const FIELDS = `id, name, email, phone, password,
  city, about, bonus, verified, role`;

export class PeopleTable {
  constructor(private readonly tx: Tx) {}

  async byEmail(email: string): Promise<Person | undefined> {
    const { rows } = await this.tx.query(
      `SELECT ${FIELDS} FROM people WHERE email = lower($1)`, [email],
    );
    return rows[0];
  }

  async find(id: number): Promise<Person | undefined> {
    const { rows } = await this.tx.query(
      `SELECT ${FIELDS} FROM people WHERE id = $1`, [id],
    );
    return rows[0];
  }

  /** Меняет то, что названо. Полей, которых нет, не трогает. */
  async update(id: number, changes: Partial<Person>) {
    const fields = Object.entries(changes).filter(([, value]) => value !== undefined);
    if (fields.length === 0) return;
    const set = fields.map(([name], i) => `${name} = $${i + 2}`).join(', ');
    await this.tx.query(
      `UPDATE people SET ${set} WHERE id = $1`, [id, ...fields.map(([, value]) => value)],
    );
  }

  async addBonus(id: number, rubles: number) {
    await this.tx.query('UPDATE people SET bonus = bonus + $2 WHERE id = $1', [id, rubles]);
  }

  async setPassword(id: number, password: string) {
    await this.tx.query('UPDATE people SET password = $2 WHERE id = $1', [id, password]);
  }

  async byPhone(phone: string): Promise<Person | undefined> {
    const { rows } = await this.tx.query(
      `SELECT ${FIELDS} FROM people WHERE phone = $1`, [phone],
    );
    return rows[0];
  }
}
