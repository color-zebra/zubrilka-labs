import type { Request } from 'express';
import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { cookie } from '../secrets.ts';
import { SessionsTable } from './sessions.table.ts';

/** Кто пришёл. Не вошёл — 401. */
export async function whoCame(request: Request) {
  const person = await transaction((tx) =>
    new SessionsTable(tx).whoIs(cookie(request, 'sid')));
  if (!person) throw new Refusal(401, 'Войдите');
  return person;
}
