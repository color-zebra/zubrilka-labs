import type { Tx } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import type { Note } from './note.ts';
import { type Staff, StaffTable } from './staff.table.ts';

/** По записке от компании находит нашего сотрудника. Пришёл впервые — заводит. */
export async function enter(tx: Tx, note: Note): Promise<Staff> {
  const table = new StaffTable(tx);
  const companyId = await table.companyOf(note.iss);
  if (!companyId) throw new Refusal(401, 'Такой компании у нас нет');

  const staff = await table.byEmail(note.email);
  return staff ?? table.create(companyId, note);
}
