import { BANK_GAP, FIRST_PAUSE, LOCK_LIMIT, MAX_TRIES, STALLED_EVERY } from '../times.ts';

/** Что делать с заданием, когда оно сделано и когда не вышло. */
export const JOB: JobsOptions = {
  attempts: MAX_TRIES,
  // Пауза каждый раз вдвое длиннее, и половина её — случайная.
  backoff: { type: 'exponential', delay: FIRST_PAUSE, jitter: 0.5 },
  // Сутки помним сделанное: перекладчик может положить то же задание ещё раз.
  removeOnComplete: { age: 24 * 60 * 60 },
};

// queue/refunds.worker.ts
import { type Job, UnrecoverableError, Worker } from 'bullmq';

import { Hopeless, TooOften } from '../bank/index.ts';

/** Само дело. Ошибка значит «не вышло», а её вид говорит пакету, что делать дальше. */
async process(job: Job<RefundData>) {
  const { refundId } = job.data;
  try {
    await this.returnDeposit.run(refundId, `refund-${refundId}`);
  } catch (error) {
    if (error instanceof TooOften) {
      await this.queue.rateLimit(error.wait);
      throw Worker.RateLimitError();
    }
    if (error instanceof Hopeless) throw new UnrecoverableError(error.message);
    throw error;
  }
}

// bank/bank.ts
import { BANK_LIMIT } from '../times.ts';

/** Вернуть гостю деньги. key — ключ повтора: по нему банк узнаёт просьбу, которую уже выполнил. */
async refund(refund: BankRefund, key: string) {
  const answer = await fetch(`${process.env.NEIGHBORS_URL}/bank/refunds`, {
    method: 'POST',
    headers: { 'Idempotency-Key': key },
    body: JSON.stringify(refund),
    signal: AbortSignal.timeout(BANK_LIMIT),
  });
  if (answer.status === 429) {
    throw new TooOften(Number(answer.headers.get('retry-after') ?? 1) * 1000);
  }
  if (answer.status === 422) {
    const { error } = await answer.json() as { error: string };
    throw new Hopeless(error);
  }
  if (!answer.ok) throw new Error(`Банк ответил ${answer.status}`);
  return answer.json();
}
