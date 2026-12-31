import type { Response } from 'express';
import type { Tx } from '../db/index.ts';
import { newSecret, print } from '../secrets.ts';

/** Знакомые браузеры: в cookie device у человека секрет, в таблице — его отпечаток. */
export class DevicesTable {
  constructor(private readonly tx: Tx) {}

  /** С этого браузера уже входил именно этот человек. */
  async knows(personId: number, secret: string | undefined): Promise<boolean> {
    if (!secret) return false;
    const { rowCount } = await this.tx.query(
      'SELECT 1 FROM devices WHERE id = $1 AND person_id = $2',
      [print(secret), personId],
    );
    return rowCount === 1;
  }

  async remember(personId: number, response: Response) {
    const secret = newSecret();
    await this.tx.query(
      'INSERT INTO devices (id, person_id) VALUES ($1, $2)',
      [print(secret), personId],
    );
    response.cookie('device', secret, {
      httpOnly: true, sameSite: 'lax', maxAge: 365 * 86_400_000,
    });
  }

  /** Забывает все браузеры человека, кроме этого. */
  async forgetOthers(personId: number, secret = '') {
    await this.tx.query(
      'DELETE FROM devices WHERE person_id = $1 AND id <> $2',
      [personId, print(secret)],
    );
  }
}
