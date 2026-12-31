// Индекс: куски текста и их векторы в файле SQLite. Переживает перезапуск сервера.
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { settings } from './settings.ts';

export interface NewPiece {
  text: string;
  /** Чей это договор. null — общие правила, их видят все. */
  owner: string | null;
  /** Отпечаток текста: изменилась хоть одна буква — отпечаток другой. */
  hash: string;
}

export interface Piece extends NewPiece {
  id: number;
  vector: Float32Array;
}

mkdirSync(settings.dataDir, { recursive: true });
const db = new DatabaseSync(`${settings.dataDir}/index.db`);
db.exec('CREATE TABLE IF NOT EXISTS pieces (id INTEGER PRIMARY KEY, text TEXT NOT NULL, owner TEXT, hash TEXT NOT NULL, vector BLOB NOT NULL)');

export const newPiece = (text: string, owner: string | null): NewPiece => ({
  text,
  owner,
  hash: createHash('sha256').update(`${owner}\n${text}`).digest('hex'),
});

export function allPieces(): Piece[] {
  return db.prepare('SELECT * FROM pieces ORDER BY id').all().map((row: any) => ({
    ...row,
    vector: new Float32Array(new Uint8Array(row.vector).buffer),
  }));
}

/** Записывает куски вместе с векторами: vectors[0] — вектор куска pieces[0]. */
export function savePieces(pieces: NewPiece[], vectors: number[][]) {
  const insert = db.prepare('INSERT INTO pieces (text, owner, hash, vector) VALUES (?, ?, ?, ?)');
  pieces.forEach(({ text, owner, hash }, i) => insert.run(text, owner, hash, new Uint8Array(new Float32Array(vectors[i]).buffer)));
}

export function removePieces(ids: number[]) {
  const remove = db.prepare('DELETE FROM pieces WHERE id = ?');
  for (const id of ids) remove.run(id);
}
