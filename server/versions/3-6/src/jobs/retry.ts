import { FIRST_PAUSE, MAX_PAUSE } from '../times.ts';

/** Сколько ждать после неудачи, мс. tries — сколько раз уже не вышло, считая эту: 1, 2, 3… */
export function pauseAfter(tries: number): number {
  const full = Math.min(FIRST_PAUSE * 2 ** (tries - 1), MAX_PAUSE);
  // Половина твёрдая, половина случайная: двадцать заданий не проснутся в один миг.
  return full / 2 + (Math.random() * full) / 2;
}
