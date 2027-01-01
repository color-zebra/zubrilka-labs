import { transaction } from '../db/index.ts';
import { type Job, JobsTable } from '../jobs/index.ts';
import { sendLetter, sendRefundLetter } from '../letters/index.ts';
import { askService } from '../payments/index.ts';
import { checkPhoto, erasePhoto } from '../photos/index.ts';
import { sendRefund } from '../refunds/index.ts';
import { FIRST_PAUSE, MAX_PAUSE, MAX_TRIES, TAKE_SECONDS } from '../times.ts';

/** Само дело: для каждого вида задания — своё. Ошибка значит «не вышло, попробуем ещё раз». */
async function work(job: Job) {
  switch (job.kind) {
    case 'letter':
      return sendLetter(job.payload.bookingId);
    case 'ask':
      return askService(job.payload.paymentId);
    case 'refund':
      return sendRefund(job.payload.refundId);
    case 'refund-letter':
      return sendRefundLetter(job.payload.refundId);
    case 'check-photo':
      return checkPhoto(job.payload.photoId);
    case 'erase-photo':
      return erasePhoto(job.payload.photoId);
  }
}

/** Одно задание. false — делать нечего. Пока идёт дело, соединение с базой свободно. */
export async function doJob(): Promise<boolean> {
  const job = await transaction((tx) => new JobsTable(tx).next());
  if (!job) return false;
  const timer = setInterval(() => {
    transaction((tx) => new JobsTable(tx).prolong(job))
      .catch((error) => console.warn(`Не продлили: ${error.message}`));
  }, (TAKE_SECONDS * 1000) / 3);
  try {
    await work(job).finally(() => clearInterval(timer));
    await transaction((tx) => new JobsTable(tx).markDone(job));
  } catch (error) {
    const tries = job.tries + 1;
    await transaction((tx) => tries >= MAX_TRIES
      ? new JobsTable(tx).putAside(job, String(error))
      : new JobsTable(tx).countTry(job, String(error), pauseAfter(tries)));
  }
  return true;
}

/** Пауза растёт вдвое, но не бесконечно. Половина её случайная: задания не проснутся в один миг. */
function pauseAfter(tries: number) {
  const full = Math.min(FIRST_PAUSE * 2 ** (tries - 1), MAX_PAUSE);
  return full / 2 + (Math.random() * full) / 2;
}
