// Ночная смена: берёт объявления по одному, отдаёт агенту и записывает, что он предложил.
import { reviewListing } from './agent.ts';
import { ModelFailed, TooLong } from './model.ts';
import { hasProposal, lastNight, proposalsOf, saveProposal, type Verdict } from './proposals.ts';
import { loadProgress, saveProgress } from './progress.ts';
import { newListings, resetQueue, statuses } from './queue.ts';

let running = 0;
/** Чем кончилась последняя смена, если она упала. */
let failure: string | null = null;

async function review(night: number, listing: ReturnType<typeof newListings>[number]): Promise<Verdict> {
  try {
    return await reviewListing(night, listing);
  } catch (error) {
    if (error instanceof TooLong) return { decision: 'human', reason: 'Переписка с моделью не поместилась в окно.' };
    if (error instanceof ModelFailed) {
      console.error(`Смена ${night}, объявление № ${listing.id}:`, error);
      return { decision: 'human', reason: 'Модель не ответила.' };
    }
    throw error;
  }
}

async function runNight(night: number) {
  for (const listing of newListings()) {
    if (hasProposal(night, listing.id)) continue;
    console.log(`Смена ${night}: беру объявление № ${listing.id}`);
    const verdict = await review(night, listing);
    saveProposal(night, listing.id, verdict);
    console.log(`Смена ${night}: объявление № ${listing.id} — ${verdict.decision}`);
  }
}

/** Начинает смену и не ждёт её конца. fresh — новая смена с полной очередью, иначе продолжается последняя. */
export function startNight(fresh: boolean) {
  const last = lastNight();
  const night = fresh || last === 0 ? last + 1 : last;
  if (night !== last) {
    if (fresh) resetQueue();
    // Объявление 0 — отметка, что такая смена была.
    saveProgress(night, 0, { messages: [], steps: 0, tokens: 0 });
  }
  running += 1;
  failure = null;
  runNight(night)
    .catch((error) => {
      failure = String(error);
      console.error(`Смена ${night} оборвалась:`, error);
    })
    .finally(() => (running -= 1));
  return { night };
}

/** Что видит модератор. */
export function nightReport() {
  const night = lastNight();
  return {
    night,
    running: running > 0,
    failure,
    proposals: proposalsOf(night),
    listings: statuses().map((row) => ({ ...row, steps: loadProgress(night, row.id)?.steps ?? 0 })),
  };
}
