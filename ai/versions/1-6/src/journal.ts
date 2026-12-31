// Журнал: чем была занята модель. Одна строка — одна работа: ответ жильцу, разбор объявления, проверка ночью.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { settings } from './settings.ts';

export interface ModelCall {
  /** День: 2028-12-18. */
  day: string;
  feature: string;
  /** Сколько миллисекунд это заняло. */
  ms: number;
  /** Ответила модель, ушло человеку, или жилец закрыл страницу, не дождавшись. */
  outcome: 'answered' | 'human' | 'cancelled';
}

const FRESH = `${settings.dataDir}/calls.tsv`;

function read(path: string): ModelCall[] {
  if (!existsSync(path)) return [];
  const lines = readFileSync(path, 'utf8').trim().split('\n').filter(Boolean);
  return lines.map((line) => line.split('\t')).map(([day, feature, ms, outcome]) => ({ day, feature, ms: Number(ms), outcome: outcome as ModelCall['outcome'] }));
}

/** Прошлая неделя и то, что модель сделала сегодня. */
export const allCalls = () => [...read(settings.callsFile), ...read(FRESH)];

/** Выполняет работу и записывает её в журнал. */
export async function logged<T extends { human?: boolean }>(feature: string, work: () => Promise<T>): Promise<T> {
  const began = Date.now();
  const result = await work();
  const day = new Date().toISOString().slice(0, 10);
  appendFileSync(FRESH, `${[day, feature, Date.now() - began, result.human ? 'human' : 'answered'].join('\t')}\n`);
  return result;
}
