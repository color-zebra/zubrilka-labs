// Журнал агента: докуда он дошёл с объявлением.
import type { Message } from './model.ts';
import { db } from './proposals.ts';

export interface Progress {
  /** Вся переписка с моделью: просьба, её ответы, результаты инструментов. */
  messages: Message[];
  /** Сколько раз спросили модель и сколько токенов на это ушло. */
  steps: number;
  tokens: number;
}

export const saveProgress = (night: number, listing: number, progress: Progress) =>
  db.prepare('INSERT OR REPLACE INTO progress VALUES (?, ?, ?)').run(night, listing, JSON.stringify(progress));

/** Записи нет — null. */
export function loadProgress(night: number, listing: number): Progress | null {
  const row = db.prepare('SELECT state FROM progress WHERE night = ? AND listing = ?').get(night, listing);
  return row ? JSON.parse(String(row.state)) : null;
}
