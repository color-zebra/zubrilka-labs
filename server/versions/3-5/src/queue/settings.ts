import type { JobsOptions, WorkerOptions } from 'bullmq';
import { BANK_GAP, FIRST_PAUSE, LOCK_LIMIT, MAX_TRIES, STALLED_EVERY } from '../times.ts';

/** Что делать с заданием, когда оно сделано и когда не вышло. */
export const JOB: JobsOptions = { removeOnComplete: true };

/** Как работать исполнителю. */
export const WORKER: Partial<WorkerOptions> = {
  // Не чаще одного звонка в банк за 220 мс, один предел на всех исполнителей очереди.
  limiter: { max: 1, duration: BANK_GAP },
  // Замок и есть «взято до». Пакет продлевает его сам, пока исполнитель жив.
  lockDuration: LOCK_LIMIT,
  // Как часто искать задания, чей замок истёк.
  stalledInterval: STALLED_EVERY,
};
