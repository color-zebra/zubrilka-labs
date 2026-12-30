import { BANK_GAP, BANK_LIMIT } from '../times.ts';

import { setTimeout as sleep } from 'node:timers/promises';

import { transaction } from '../db/index.ts';

import { TooOften } from './errors.ts';

import { LimitsTable } from './limits.table.ts';

/** Вернуть гостю деньги. key — ключ повтора: по нему банк узнаёт просьбу, которую уже выполнил. */
async refund(refund: BankRefund, key: string) {
  const turn = await transaction((tx) => new LimitsTable(tx).turn('bank', BANK_GAP));
  await sleep(turn);
  const answer = await fetch(`${process.env.NEIGHBORS_URL}/bank/refunds`, {
    method: 'POST',
    headers: { 'Idempotency-Key': key },
    body: JSON.stringify(refund),
    signal: AbortSignal.timeout(BANK_LIMIT),
  });
  if (answer.status === 429) {
    const wait = Number(answer.headers.get('retry-after') ?? 1) * 1000;
    await transaction((tx) => new LimitsTable(tx).hold('bank', wait));
    throw new TooOften(wait);
  }
  if (!answer.ok) throw new Error(`Банк ответил ${answer.status}`);
  return answer.json();
}

// jobs/jobs.table.ts
/** Не сейчас: задание вернётся через pause мс, и это не считается неудачей. */
async postpone({ id, takeNo }: Job, pause: number) {
  await this.tx.query(
    `UPDATE jobs SET taken_until = NULL,
            not_before = now() + make_interval(secs => $3 / 1000.0)
     WHERE id = $1 AND take_no = $2`,
    [id, takeNo, pause],
  );
}

// jobs/runner.ts
import { TooOften } from '../bank/index.ts';

/** Что делать с заданием, которое не вышло. */
private async fail(job: Job, error: unknown) {
  await transaction(async (tx) => {
    const jobs = new JobsTable(tx);
    if (error instanceof TooOften) return jobs.postpone(job, error.wait);
    return jobs.countTry(job, String(error), pauseAfter(job.tries + 1));
  });
}
