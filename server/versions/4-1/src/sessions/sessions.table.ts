import type { Response } from 'express';
import { randomBytes } from 'node:crypto';
import type { Tx } from '../db/index.ts';

/** Запись о входе остаётся в базе, а номер уходит в cookie. */
export async function giveSession(tx: Tx, personId: number, response: Response) {
  const id = randomBytes(32).toString('base64url');
  await tx.query('INSERT INTO sessions (id, person_id) VALUES ($1, $2)', [id, personId]);
  response.cookie('sid', id, { httpOnly: true, sameSite: 'lax' });
}
