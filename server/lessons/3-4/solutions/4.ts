/** С разбора — обратно в работу. false — такого задания на разборе нет. */
async retry(id: number): Promise<boolean> {
  const { rowCount } = await this.tx.query(
    `UPDATE jobs SET state = 'waiting', tries = 0, not_before = now()
     WHERE id = $1 AND state = 'review'`,
    [id],
  );
  return rowCount === 1;
}

/** Два числа для дежурного: oldest — сколько секунд ждёт самое старое задание, review — сколько лежит на разборе. */
async health(): Promise<{ oldest: number; review: number }> {
  const { rows } = await this.tx.query(
    `SELECT count(*) FILTER (WHERE state = 'review')::integer AS review,
            coalesce(extract(epoch FROM
              now() - min(created_at) FILTER (WHERE state = 'waiting')), 0)::integer AS oldest
     FROM jobs`,
  );
  return rows[0];
}
