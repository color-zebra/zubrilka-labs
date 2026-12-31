import type { Response } from 'express';
import type { Tx } from '../db/index.ts';
import { type Person, PeopleTable } from '../people/index.ts';
import { newSecret, print } from '../secrets.ts';

/** Кто сейчас внутри: в cookie sid у человека секрет, в таблице — его отпечаток. */
export class SessionsTable {
  constructor(private readonly tx: Tx) {}

  async open(personId: number, response: Response) {
    const secret = newSecret();
    await this.tx.query(
      'INSERT INTO sessions (id, person_id) VALUES ($1, $2)',
      [print(secret), personId],
    );
    response.cookie('sid', secret, { httpOnly: true, sameSite: 'lax' });
  }

  async whoIs(secret: string | undefined): Promise<Person | undefined> {
    if (!secret) return undefined;
    const { rows } = await this.tx.query(
      'SELECT person_id FROM sessions WHERE id = $1', [print(secret)],
    );
    return rows[0] && new PeopleTable(this.tx).find(rows[0].person_id);
  }

  async close(secret: string) {
    await this.tx.query('DELETE FROM sessions WHERE id = $1', [print(secret)]);
  }

  /** Закрывает все сессии человека, кроме этой. */
  async closeOthers(personId: number, secret: string) {
    await this.tx.query(
      'DELETE FROM sessions WHERE person_id = $1 AND id <> $2',
      [personId, print(secret)],
    );
  }
}
