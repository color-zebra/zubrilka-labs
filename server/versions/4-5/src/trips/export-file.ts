import { type Staff } from '../company/index.ts';
import type { Tx } from '../db/index.ts';
import { TripsTable } from './trips.table.ts';

/** Записывает задание: сделать файл. */
export async function orderFile(tx: Tx, viewer: Staff): Promise<number> {
  const { rows } = await tx.query(
    'INSERT INTO exports (company_id) VALUES ($1) RETURNING id', [viewer.company_id],
  );
  return rows[0].id;
}

/** Делает файл по заданию. Работает в фоне: запроса, сессии и человека здесь уже нет. */
export async function makeFile(tx: Tx, id: number) {
  const { rows } = await tx.query('SELECT * FROM exports WHERE id = $1', [id]);
  const trips = await new TripsTable(tx).all(rows[0].company_id);
  const lines = trips.map((trip) =>
    [trip.id, trip.department, trip.city, trip.starts, trip.cost].join(';'));
  await tx.query('UPDATE exports SET file = $2 WHERE id = $1',
    [id, ['номер;отдел;город;начало;рублей', ...lines].join('\n')]);
}
