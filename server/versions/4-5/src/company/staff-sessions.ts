import type { Request, Response } from 'express';
import { transaction, type Tx } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { cookie, newSecret, print } from '../secrets.ts';
import { type Staff, StaffTable } from './staff.table.ts';

/** Открывает рабочую сессию. Она отдельная от сессии гостя: cookie work, а не sid. */
export async function openWork(tx: Tx, staffId: number, response: Response) {
  const secret = newSecret();
  await tx.query('INSERT INTO staff_sessions (id, staff_id) VALUES ($1, $2)', [print(secret), staffId]);
  response.cookie('work', secret, { httpOnly: true, sameSite: 'lax' });
}

/** Какой сотрудник пришёл. Отдел и роль — всегда из базы, какие они сейчас. */
export async function whoWorks(request: Request): Promise<Staff> {
  const secret = cookie(request, 'work');
  const staff = secret && await transaction(async (tx) => {
    const { rows } = await tx.query('SELECT staff_id FROM staff_sessions WHERE id = $1', [print(secret)]);
    return rows[0] && new StaffTable(tx).find(rows[0].staff_id);
  });
  if (!staff) throw new Refusal(401, 'Войдите через свою компанию');
  return staff;
}
