// Предложения модератору: что агент советует сделать с объявлением. Решает человек, утром.
import { openShiftDb } from './shift-db.ts';

export interface Verdict {
  /** Опубликовать, спросить хозяина или пусть решает человек. */
  decision: 'publish' | 'ask_owner' | 'human';
  reason: string;
}

const PROPOSALS = `
CREATE TABLE IF NOT EXISTS proposals (
  id INTEGER PRIMARY KEY,
  night INTEGER NOT NULL,
  listing INTEGER NOT NULL,
  decision TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting'
)`;

export const db = openShiftDb(PROPOSALS);

/** Записывает предложение по объявлению. */
export function saveProposal(night: number, listing: number, { decision, reason }: Verdict) {
  db.prepare('INSERT INTO proposals (night, listing, decision, reason) VALUES (?, ?, ?, ?)').run(night, listing, decision, reason);
}

export const proposalsOf = (night: number) => db.prepare('SELECT * FROM proposals WHERE night = ? ORDER BY listing, id').all(night);
export const hasProposal = (night: number, listing: number) => proposalsOf(night).some((proposal) => proposal.listing === listing);
export const lastNight = () => Number(db.prepare('SELECT max(night) AS night FROM progress').get()?.night ?? 0);
