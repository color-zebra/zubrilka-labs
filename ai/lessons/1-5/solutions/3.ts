const PROPOSALS = `
CREATE TABLE IF NOT EXISTS proposals (
  id INTEGER PRIMARY KEY,
  night INTEGER NOT NULL,
  listing INTEGER NOT NULL,
  decision TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting',
  UNIQUE (night, listing)
)`;

/** Записывает предложение по объявлению. Второе за ту же ночь база не примет, первое останется. */
export function saveProposal(night: number, listing: number, { decision, reason }: Verdict) {
  db.prepare('INSERT INTO proposals (night, listing, decision, reason) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING').run(night, listing, decision, reason);
}
