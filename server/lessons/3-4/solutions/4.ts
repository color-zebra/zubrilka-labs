/** С разбора — обратно в работу, с полным запасом попыток. false — такого задания на разборе нет. */
async retry(id: number): Promise<boolean> {
  const { rowCount } = await this.tx.query(
    `UPDATE jobs SET state = 'waiting', tries = 0, not_before = now()
     WHERE id = $1 AND state = 'review'`,
    [id],
  );
  return rowCount === 1;
}

/** Два числа для дежурного. Считает база, поэтому они верны, даже когда исполнителей нет. */
async health(): Promise<{ oldest: number; review: number }> {
  const { rows } = await this.tx.query(
    `SELECT count(*) FILTER (WHERE state = 'review')::integer AS review,
            coalesce(extract(epoch FROM
              now() - min(created_at) FILTER (WHERE state = 'waiting')), 0)::integer AS oldest
     FROM jobs`,
  );
  return rows[0];
}

// jobs/jobs.controller.ts
import { transaction } from '../db/index.ts';

import { JobsTable } from './jobs.table.ts';

/** Запустить отложенное задание заново. */
@Post(':id/retry')
@HttpCode(200)
async retry(@Param('id', ParseIntPipe) id: number) {
  return { ok: await transaction((tx) => new JobsTable(tx).retry(id)) };
}

// health/health.controller.ts
import { ping, transaction } from '../db/index.ts';

import { JobsTable } from '../jobs/index.ts';

/** Здоровы ли фоновые дела: oldest — сколько секунд ждёт самое старое задание, review — сколько лежит на разборе. */
@Get('jobs')
async jobs() {
  return transaction((tx) => new JobsTable(tx).health());
}
