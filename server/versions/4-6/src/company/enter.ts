import type { Tx } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import type { Note } from './note.ts';
import { type Staff, StaffTable } from './staff.table.ts';

/** По записке от компании находит нашего сотрудника. Пришёл впервые — заводит. */
export async function enter(tx: Tx, note: Note): Promise<Staff> {
  const table = new StaffTable(tx);
  const companyId = await table.companyOf(note.iss);
  if (!companyId) throw new Refusal(401, 'Такой компании у нас нет');

  const staff = await table.bySubject(companyId, note.sub);
  if (!staff) return table.create(companyId, note);
  // Имя и почта могли смениться, а человек тот же.
  return table.refresh(staff.id, note);
}
