/** Берёт задание на время: «взято до». Не успели к сроку — задание снова ничьё. */
async next(): Promise<Job | undefined> {
  const { rows } = await this.tx.query(
    `UPDATE jobs SET taken_until = now() + make_interval(secs => $1)
     WHERE id = ANY(ARRAY(
       SELECT id FROM jobs
       WHERE state = 'waiting' AND (taken_until IS NULL OR taken_until < now())
       ORDER BY tries, id
       LIMIT 1
       FOR UPDATE SKIP LOCKED
     ))
     RETURNING id, kind, payload, tries`,
    [TAKE_SECONDS],
  );
  return rows[0];
}

import { TAKE_SECONDS } from '../times.ts';

/** Не вышло: снимаем «взято до», чтобы задание взяли снова. */
async countTry(id: number, error: string) {
  await this.tx.query(
    `UPDATE jobs SET tries = tries + 1, last_error = $2, taken_until = NULL
     WHERE id = $1`,
    [id, error],
  );
}

// jobs/runner.ts
/** Одно задание. false — делать нечего. Пока идёт дело, соединение с базой свободно. */
async step(): Promise<boolean> {
  const job = await transaction((tx) => new JobsTable(tx).next());
  if (!job) return false;
  try {
    await this.work(job);
    await transaction((tx) => new JobsTable(tx).markDone(job.id));
  } catch (error) {
    await transaction((tx) => new JobsTable(tx).countTry(job.id, String(error)));
  }
  return true;
}
