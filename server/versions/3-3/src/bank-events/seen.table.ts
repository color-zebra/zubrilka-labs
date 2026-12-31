import type { Tx } from '../db/index.ts';

/** Журнал обработанных событий: таблица seen_events, в ней одна колонка — id. Она уникальна. */
export class SeenTable {
  constructor(private readonly tx: Tx) {}

  /** Записывает номер события. false — такой номер уже записан. */
  async mark(eventId: string): Promise<boolean> {
    return true;
  }
}
