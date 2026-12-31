import type { Staff } from '../company/index.ts';
import type { Tx } from '../db/index.ts';

export interface Trip {
  id: number;
  company_id: number;
  staff_id: number;
  /** Отдел, который платит. */
  department: string;
  city: string;
  /** Дни как в календаре: 2032-07-12. */
  starts: string;
  ends: string;
  cost: number;
  status: 'waiting' | 'approved' | 'cancelled';
}

const TRIPS = `SELECT id, company_id, staff_id, department, city,
  starts::text, ends::text, cost, status FROM trips`;

/** Что человеку видно: финансовому директору — вся компания, руководителю — его отдел, остальным — своё. */
const VISIBLE = `company_id = $1
  AND ($2 = 'finance' OR ($2 = 'approver' AND department = $3) OR staff_id = $4)`;
/** Четыре значения для VISIBLE. Свои добавляйте после них, с $5. */
const who = (viewer: Staff) =>
  [viewer.company_id, viewer.role, viewer.department, viewer.id];

export class TripsTable {
  constructor(private readonly tx: Tx) {}

  /** Страница «Поездки»: двадцать последних. */
  async list(viewer: Staff): Promise<Trip[]> {
    const { rows } = await this.tx.query(
      `${TRIPS} WHERE ${VISIBLE} ORDER BY trips.starts DESC, id LIMIT 20`, who(viewer),
    );
    return rows;
  }

  /** «Всего поездок» внизу страницы. */
  async count(viewer: Staff): Promise<number> {
    const { rows } = await this.tx.query(
      `SELECT count(*)::integer AS total FROM trips WHERE ${VISIBLE}`, who(viewer),
    );
    return rows[0].total;
  }

  /** Поиск по городу. */
  async inCity(viewer: Staff, city: string): Promise<Trip[]> {
    const { rows } = await this.tx.query(
      `${TRIPS} WHERE ${VISIBLE} AND city = $5 ORDER BY trips.starts DESC, id LIMIT 20`,
      [...who(viewer), city],
    );
    return rows;
  }

  /** Одна поездка. */
  async find(viewer: Staff, id: number): Promise<Trip | undefined> {
    const { rows } = await this.tx.query(
      `${TRIPS} WHERE ${VISIBLE} AND id = $5`, [...who(viewer), id],
    );
    return rows[0];
  }

  /** Все поездки для файла. */
  async all(viewer: Staff): Promise<Trip[]> {
    const { rows } = await this.tx.query(
      `${TRIPS} WHERE ${VISIBLE} ORDER BY trips.starts, id`, who(viewer),
    );
    return rows;
  }

  /** Поездки одного человека по порядку, без отменённых. */
  async ofPerson(staffId: number): Promise<Trip[]> {
    const { rows } = await this.tx.query(
      `${TRIPS} WHERE staff_id = $1 AND status <> 'cancelled' ORDER BY trips.starts, id`,
      [staffId],
    );
    return rows;
  }

  async insert(person: Staff, trip: Pick<Trip, 'city' | 'starts' | 'ends' | 'cost'>) {
    const { rows } = await this.tx.query(
      `INSERT INTO trips (company_id, staff_id, department, city, starts, ends, cost)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [person.company_id, person.id, person.department, trip.city, trip.starts, trip.ends, trip.cost],
    );
    return rows[0].id as number;
  }

  async approve(id: number) {
    await this.tx.query(`UPDATE trips SET status = 'approved' WHERE id = $1`, [id]);
  }
}
