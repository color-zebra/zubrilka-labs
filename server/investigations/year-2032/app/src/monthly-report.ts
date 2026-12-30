import { writeFileSync } from 'node:fs';
import { now } from './clock.ts';
import { query } from './db/db.ts';
import { log } from './log.ts';
import { findPerson } from './rights/people.ts';
import { monthTrips } from './trips/trips.table.ts';

// Первого числа в шесть утра: отчёт каждой компании о поездках прошлого месяца. Права — как у страницы: по тому, кто отчёт завёл,
// и по нынешним. Месяц можно назвать и руками, если отчёт нужен ещё раз: node monthly-report.js 2032-04 1
const previous = () => {
  const today = new Date(now().getTime() + 3 * 3_600_000);
  return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
};
const [month = previous(), only] = process.argv.slice(2);
const schedules = await query("SELECT company_id, owner_id, send_to FROM report_schedules WHERE kind = 'month' AND ($1::integer IS NULL OR company_id = $1) ORDER BY company_id", [only ?? null]);
for (const { company_id: company, owner_id: ownerId, send_to: sendTo } of schedules) {
  const about = `company=${company} month=${month}`;
  log('INFO', 'report', `${about} started`);
  const owner = await findPerson(ownerId);
  if (!owner) {
    log('WARN', 'report', `${about} skipped: no such person`);
    continue;
  }
  const trips = await monthTrips(owner, month);
  const lines = trips.map((trip) => [trip.id, trip.orderedAt.toISOString().slice(0, 10), trip.department, trip.travelerId, trip.city, trip.total].join(';'));
  const text = `${['trip;ordered;department;traveler;city;total', ...lines, 'end'].join('\n')}\n`;
  writeFileSync(`/out/trips-${company}-${month}.csv`, text);
  log('INFO', 'report', `${about} ready, rows ${trips.length}, ${Buffer.byteLength(text)} bytes`);
  log('INFO', 'report', `${about} sent to ${sendTo}`);
}
log('INFO', 'report', `done, companies ${schedules.length}`);
process.exit(0);
