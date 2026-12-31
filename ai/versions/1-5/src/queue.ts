// Очередь новых объявлений: хозяева прислали, модератор ещё не смотрел.
import { readFileSync } from 'node:fs';
import { db } from './proposals.ts';
import { settings } from './settings.ts';

export interface NewListing {
  id: number;
  owner: string;
  address: string;
  rooms: number;
  price: number;
  text: string;
}

const listings: NewListing[] = JSON.parse(readFileSync(settings.queueFile, 'utf8'));
for (const { id } of listings) db.prepare(`INSERT OR IGNORE INTO queue (id, status) VALUES (?, 'new')`).run(id);

export const statuses = () => db.prepare('SELECT id, status FROM queue ORDER BY id').all() as { id: number; status: 'new' | 'published' }[];

/** Объявления, которые ждут решения. */
export const newListings = () => listings.filter(({ id }) => statuses().some((row) => row.id === id && row.status === 'new'));

export const publish = (id: number) => db.prepare(`UPDATE queue SET status = 'published' WHERE id = ?`).run(id);
export const resetQueue = () => db.exec(`UPDATE queue SET status = 'new'`);
