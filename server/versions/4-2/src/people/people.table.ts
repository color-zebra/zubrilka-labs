import type { Tx } from '../db/index.ts';

export interface Person {
  id: number;
  name: string;
  email: string;
  phone: string;
  /** Соль и отпечаток пароля через двоеточие. */
  password: string;
}

const FIELDS = 'id, name, email, phone, password';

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
