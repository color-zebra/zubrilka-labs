import { setTimeout as sleep } from 'node:timers/promises';
import { IDLE, ROUND } from '../times.ts';

/** Просьба остановиться: начатое доделаем, нового не возьмём. */
let stopping = false;
export const stop = () => {
  stopping = true;
};

/** Круг исполнителя: одно дело за другим. step отвечает false, когда делать нечего. */
export async function loop(step: () => Promise<boolean>) {
  while (!stopping) {
    const worked = await step().catch((error) => {
      console.warn(`Круг сорвался: ${error.message}`);
      return false;
    });
    if (!worked) await sleep(IDLE);
  }
}

/** Круг по часам: прошли по всем, отдохнули, прошли снова. */
export async function everyRound(step: () => Promise<void>) {
  while (!stopping) {
    await step().catch((error) => console.warn(`Круг сорвался: ${error.message}`));
    await sleep(ROUND);
  }
}
