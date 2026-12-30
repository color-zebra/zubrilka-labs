import { query } from '../db/db.ts';
import type { Person } from '../rights/people.ts';
import { type Trip, visibleTrips } from '../rights/rights.ts';

const FIELDS = `t.id, t.company_id AS "companyId", t.traveler_id AS "travelerId", t.department_id AS "departmentId", d.code AS department,
  t.city, t.check_in AS "checkIn", t.check_out AS "checkOut", t.total, t.status, t.ordered_at AS "orderedAt"`;
const FROM = 'FROM trips AS t JOIN departments AS d ON d.id = t.department_id';

export const findTrip = async (id: number): Promise<Trip | undefined> => (await query(`SELECT ${FIELDS} ${FROM} WHERE t.id = $1`, [id]))[0];
export const ownTrips = (me: Person) => query(`SELECT ${FIELDS} ${FROM} WHERE t.traveler_id = $1 ORDER BY t.id DESC LIMIT 20`, [me.id]);

/** Условие вложено в запрос: чужих отделов в ответе нет. */
export const waitingTrips = (me: Person) =>
  query(
    `SELECT ${FIELDS} ${FROM}
     WHERE t.status = 'waiting' AND t.company_id = $1 AND t.traveler_id <> $2 AND t.department_id = ANY($3) AND ($4::integer IS NULL OR t.total <= $4)
     ORDER BY t.id`,
    [me.companyId, me.id, me.role === 'approver' ? [...me.departments, ...me.deputyFor] : [], me.limit],
  );

/** Отдел записывают в поездку сразу: платит тот, кто заказывал. */
export const insertTrip = async (me: Person, trip: { city: string; checkIn: string; checkOut: string; total: number }, at: string) =>
  (
    await query(
      `INSERT INTO trips (company_id, traveler_id, department_id, city, check_in, check_out, total, ordered_at, status)
       SELECT $1, $2, department_id, $3, $4, $5, $6, $7, 'waiting' FROM people_departments WHERE person_id = $2 ORDER BY added_at DESC LIMIT 1 RETURNING id`,
      [me.companyId, me.id, trip.city, trip.checkIn, trip.checkOut, trip.total, at],
    )
  )[0];

export const approve = (id: number, by: number, at: string) =>
  query("UPDATE trips SET status = 'approved', decided_by = $2, decided_at = $3 WHERE id = $1", [id, by, at]);

/** Согласованные поездки, которые заказали за месяц ("2032-04"), — только те, что этому человеку видны. */
export function monthTrips(who: Person, month: string) {
  const { where, values } = visibleTrips(who);
  return query(
    `SELECT ${FIELDS} ${FROM}
     WHERE ${where} AND t.status = 'approved' AND to_char(t.ordered_at, 'YYYY-MM') = $${values.length + 1}
     ORDER BY t.id`,
    [...values, month],
  );
}
