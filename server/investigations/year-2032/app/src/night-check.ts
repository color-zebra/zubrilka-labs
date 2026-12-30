import { readFileSync } from 'node:fs';
import { query } from './db/db.ts';
import { log } from './log.ts';

// Ночная сверка: список сотрудников банка против нашего. Каталог приходит только с переменами, а молчание бывает и от обрыва связи.
interface Employee {
  id: string;
  email: string;
  active: boolean;
}
const theirs: Employee[] = JSON.parse(readFileSync('/out/employees.json', 'utf8'));
const ours: Employee[] = await query('SELECT scim_id AS id, email, active FROM people WHERE company_id = 1');
const byId = new Map(ours.map((person) => [person.id, person]));
log('INFO', 'check', `company=1 list received, ${theirs.length} people`);
const wrong = { missing: 0, email: 0, active: 0 };
for (const one of theirs) {
  const mine = byId.get(one.id);
  if (!mine) wrong.missing += 1;
  else if (mine.active !== one.active) wrong.active += 1;
  else if (mine.email !== one.email) wrong.email += 1;
}
log('INFO', 'check', `company=1 compared: missing ${wrong.missing}, active ${wrong.active}, email ${wrong.email}`);
log('INFO', 'check', 'company=1 done');
process.exit(0);
