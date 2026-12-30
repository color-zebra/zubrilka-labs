import { query } from './db/db.ts';
import { findPerson } from './rights/people.ts';
import { monthTrips } from './trips/trips.table.ts';

// Сколько поездок за месяц видит каждый из названных людей по нынешним правам: node who-sees.js 2032-04 3017 3197
const [month, ...people] = process.argv.slice(2);
console.log('person  role      department   trips');
for (const id of people) {
  const person = await findPerson(Number(id));
  if (!person) continue;
  const [{ codes }] = await query('SELECT string_agg(code, \',\' ORDER BY id) AS codes FROM departments WHERE id = ANY($1)', [person.departments]);
  console.log(`${id}    ${person.role.padEnd(8)}  ${codes.padEnd(11)}  ${String((await monthTrips(person, month!)).length).padStart(5)}`);
}
process.exit(0);
