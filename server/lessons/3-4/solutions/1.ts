import { FIRST_PAUSE, MAX_PAUSE } from '../times.ts';

/** Сколько ждать после неудачи, мс. tries — сколько раз уже не вышло, считая эту: 1, 2, 3… */
export function pauseAfter(tries: number): number {
  const full = Math.min(FIRST_PAUSE * 2 ** (tries - 1), MAX_PAUSE);
  // Половина твёрдая, половина случайная: двадцать заданий не проснутся в один миг.
  return full / 2 + (Math.random() * full) / 2;
}

// jobs/jobs.table.ts
/** Берёт задание на время: «взято до». Не успели к сроку — задание снова ничьё. */
async next(): Promise<Job | undefined> {
  const { rows } = await this.tx.query(
    `UPDATE jobs SET take_no = take_no + 1,
            taken_until = now() + make_interval(secs => $1)
     WHERE id = ANY(ARRAY(
       SELECT id FROM jobs
       WHERE state = 'waiting' AND (taken_until IS NULL OR taken_until < now())
         AND not_before <= now()
       ORDER BY tries, id
       LIMIT 1
       FOR UPDATE SKIP LOCKED
     ))
     RETURNING id, kind, payload, tries, take_no AS "takeNo"`,
    [TAKE_SECONDS],
  );
  return rows[0];
}

/** Не вышло: отпускаем задание, но раньше чем через pause мс его не возьмут. */
async countTry({ id, takeNo }: Job, error: string, pause: number) {
  await this.tx.query(
    `UPDATE jobs SET tries = tries + 1, last_error = $3, taken_until = NULL,
            not_before = now() + make_interval(secs => $4 / 1000.0)
     WHERE id = $1 AND take_no = $2`,
    [id, takeNo, error, pause],
  );
}

// jobs/runner.ts
import { pauseAfter } from './retry.ts';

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
    await this.fail(job, error);
  }
  return true;
}

/** Что делать с заданием, которое не вышло. */
private async fail(job: Job, error: unknown) {
  const pause = pauseAfter(job.tries + 1);
  await transaction((tx) => new JobsTable(tx).countTry(job, String(error), pause));
}
