/** Что делать с заданием, которое не вышло. */
private async fail(job: Job, error: unknown) {
  await transaction(async (tx) => {
    const jobs = new JobsTable(tx);
    if (error instanceof TooOften) return jobs.postpone(job, error.wait);
    const tries = job.tries + 1;
    if (error instanceof Hopeless || tries >= MAX_TRIES) {
      return jobs.putAside(job, String(error));
    }
    return jobs.countTry(job, String(error), pauseAfter(tries));
  });
}

import { Hopeless, TooOften } from '../bank/index.ts';

import { IDLE, MAX_TRIES, TAKE_SECONDS } from '../times.ts';

// jobs/jobs.table.ts
/** На разбор: исполнитель его больше не возьмёт, дальше решает человек. */
async putAside({ id, takeNo }: Job, error: string) {
  await this.tx.query(
    `UPDATE jobs SET state = 'review', tries = tries + 1, last_error = $3,
            taken_until = NULL
     WHERE id = $1 AND take_no = $2`,
    [id, takeNo, error],
  );
}

// bank/bank.ts
import { Hopeless, TooOften } from './errors.ts';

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
  if (answer.status === 422) {
    const { error } = await answer.json() as { error: string };
    throw new Hopeless(error);
  }
  if (!answer.ok) throw new Error(`Банк ответил ${answer.status}`);
  return answer.json();
}
