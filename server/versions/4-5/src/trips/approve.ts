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
  const total = trip.cost;
  const reason = whyNot(decider, trip, total, rows[0].trip_limit);
  if (reason) throw new Refusal(403, reason);
  await trips.approve(id);
}
