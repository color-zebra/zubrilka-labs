async step(): Promise<boolean> {
  const job = await transaction((tx) => new JobsTable(tx).next());
  if (!job) return false;
  const timer = setInterval(() => {
    transaction((tx) => new JobsTable(tx).prolong(job.id))
      .catch((error) => console.warn(`Не продлили: ${error.message}`));
  }, (TAKE_SECONDS * 1000) / 3);
  try {
    await this.work(job).finally(() => clearInterval(timer));
    await transaction((tx) => new JobsTable(tx).markDone(job.id));
  } catch (error) {
    await transaction((tx) => new JobsTable(tx).countTry(job.id, String(error)));
  }
  return true;
}

import { IDLE, TAKE_SECONDS } from '../times.ts';

// jobs/jobs.table.ts
/** Дело ещё идёт: «взято до» сдвигается вперёд. */
async prolong(id: number) {
  await this.tx.query(
    `UPDATE jobs SET taken_until = now() + make_interval(secs => $2)
     WHERE id = $1`,
    [id, TAKE_SECONDS],
  );
}
