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

// trips/export-file.ts
import { type Staff, StaffTable } from '../company/index.ts';

/** Записывает задание: сделать файл. */
export async function orderFile(tx: Tx, viewer: Staff): Promise<number> {
  const { rows } = await tx.query(
    'INSERT INTO exports (company_id, staff_id) VALUES ($1, $2) RETURNING id',
    [viewer.company_id, viewer.id],
  );
  return rows[0].id;
}

/** Делает файл по заданию. Права берёт у того, кто просил, и такие, какие они сейчас. */
export async function makeFile(tx: Tx, id: number) {
  const { rows } = await tx.query('SELECT * FROM exports WHERE id = $1', [id]);
  const viewer = await new StaffTable(tx).find(rows[0].staff_id);
  const trips = await new TripsTable(tx).all(viewer!);
  const lines = trips.map((trip) =>
    [trip.id, trip.department, trip.city, trip.starts, trip.cost].join(';'));
  await tx.query('UPDATE exports SET file = $2 WHERE id = $1',
    [id, ['номер;отдел;город;начало;рублей', ...lines].join('\n')]);
}

// trips/exports.controller.ts
/** Скачать готовый файл. Чужой — всё равно что нет. */
@Get(':id')
async take(
  @Req() request: Request,
  @Param('id') id: string,
  @Res({ passthrough: true }) response: Response,
) {
  const viewer = await whoWorks(request);
  const { rows } = await transaction((tx) =>
    tx.query('SELECT file FROM exports WHERE id = $1 AND staff_id = $2', [Number(id), viewer.id]));
  if (!rows[0]) throw new Refusal(404, 'Такого файла нет');
  if (rows[0].file === null) return { ready: false };
  response.type('text/csv');
  return rows[0].file;
}
