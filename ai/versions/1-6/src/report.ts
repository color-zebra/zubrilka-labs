// Сводка журнала: сколько работала модель и как часто звала человека.
import type { ModelCall } from './journal.ts';

export interface DayReport {
  day: string;
  feature: string;
  /** Сколько раз модель бралась за работу. */
  calls: number;
  /** Сколько секунд она была занята, вместе с работой, которой никто не дождался. */
  seconds: number;
  /** Сколько процентов законченных работ ушло человеку. Законченных нет — null. */
  humanShare: number | null;
}

/** Одна строка на каждый день и каждую работу. */
export function dailyReport(calls: ModelCall[]): DayReport[] {
  return [];
}
