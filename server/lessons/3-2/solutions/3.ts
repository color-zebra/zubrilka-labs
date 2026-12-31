export interface Job<K extends Kind = Kind> {
  id: number;
  kind: K;
  payload: Payloads[K];
  /** Сколько раз уже не вышло. */
  tries: number;
  /** Какое это взятие по счёту: по нему узнают опоздавшего. */
  takeNo: number;
}

/** Берёт задание на время: «взято до». Не успели к сроку — задание снова ничьё. */
async next(): Promise<Job | undefined> {
  const { rows } = await this.tx.query(
    `UPDATE jobs SET take_no = take_no + 1,
            taken_until = now() + make_interval(secs => $1)
     WHERE id = ANY(ARRAY(
       SELECT id FROM jobs
       WHERE state = 'waiting' AND (taken_until IS NULL OR taken_until < now())
       ORDER BY tries, id
       LIMIT 1
       FOR UPDATE SKIP LOCKED
     ))
     RETURNING id, kind, payload, tries, take_no AS "takeNo"`,
    [TAKE_SECONDS],
  );
  return rows[0];
}

async markDone({ id, takeNo }: Job) {
  await this.tx.query(
    "UPDATE jobs SET state = 'done' WHERE id = $1 AND take_no = $2",
    [id, takeNo],
  );
}

/** Не вышло: снимаем «взято до», чтобы задание взяли снова. */
async countTry({ id, takeNo }: Job, error: string) {
  await this.tx.query(
    `UPDATE jobs SET tries = tries + 1, last_error = $3, taken_until = NULL
     WHERE id = $1 AND take_no = $2`,
    [id, takeNo, error],
  );
}

/** Дело ещё идёт: «взято до» сдвигается вперёд. */
async prolong({ id, takeNo }: Job) {
  await this.tx.query(
    `UPDATE jobs SET taken_until = now() + make_interval(secs => $3)
     WHERE id = $1 AND take_no = $2`,
    [id, takeNo, TAKE_SECONDS],
  );
}

// jobs/runner.ts
async step(): Promise<boolean> {
  const job = await transaction((tx) => new JobsTable(tx).next());
  if (!job) return false;
  const timer = setInterval(() => {
    transaction((tx) => new JobsTable(tx).prolong(job))
      .catch((error) => console.warn(`Не продлили: ${error.message}`));
  }, (TAKE_SECONDS * 1000) / 3);
  try {
    await this.work(job).finally(() => clearInterval(timer));
    await transaction((tx) => new JobsTable(tx).markDone(job));
  } catch (error) {
    await transaction((tx) => new JobsTable(tx).countTry(job, String(error)));
  }
  return true;
}
