import { nextDay } from './days.ts';
import type { Staff } from '../company/index.ts';
import type { Tx } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { type Trip, TripsTable } from './trips.table.ts';

/** Порядок компании: почему этому человеку нельзя согласовать эту поездку. null — можно. */
function whyNot(decider: Staff, trip: Trip, total: number, limit: number): string | null {
  if (trip.staff_id === decider.id) return 'Свою поездку согласует другой';
  if (decider.role === 'finance') return null;
  if (decider.role !== 'approver') return 'Согласует руководитель отдела';
  if (total > limit) return `Выходит ${total} ₽, это выше ${limit} ₽. Решает финансовый директор`;
  return null;
}

/** Согласовать поездку. */
export async function approve(tx: Tx, decider: Staff, id: number) {
  const trips = new TripsTable(tx);
  const trip = await trips.find(decider, id);
  if (!trip) throw new Refusal(404, 'Такой поездки нет');

  const { rows } = await tx.query('SELECT trip_limit FROM companies WHERE id = $1', [trip.company_id]);
  const total = withNeighbors(trip, await trips.ofPerson(trip.staff_id));
  const reason = whyNot(decider, trip, total, rows[0].trip_limit);
  if (reason) throw new Refusal(403, reason);
  await trips.approve(id);
}

/** Сколько стоит поездка вместе с соседними. all — все поездки этого человека по порядку. */
function withNeighbors(trip: Trip, all: Trip[]): number {
  let chain: Trip[] = [];
  let end = '';
  for (const one of all) {
    // Между поездками есть свободный день — цепочка кончилась.
    if (end && one.starts > nextDay(end)) {
      if (chain.some(({ id }) => id === trip.id)) break;
      chain = [];
      end = '';
    }
    chain.push(one);
    if (one.ends > end) end = one.ends;
  }
  return chain.reduce((sum, { cost }) => sum + cost, 0);
}
