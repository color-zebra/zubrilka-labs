// База ночной смены. Переживает перезапуск сервера.
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { settings } from './settings.ts';

/** Открывает базу. proposals — запрос, который создаёт таблицу предложений. */
export function openShiftDb(proposals: string): DatabaseSync {
  mkdirSync(settings.dataDir, { recursive: true });
  const db = new DatabaseSync(`${settings.dataDir}/night.db`);
  db.exec('PRAGMA busy_timeout = 2000; CREATE TABLE IF NOT EXISTS made_from (sql TEXT)');
  // База учебная: описание таблицы изменилось — начинаем с пустой. На настоящей базе пишут миграцию.
  if (db.prepare('SELECT sql FROM made_from').get()?.sql !== proposals) {
    db.exec('DROP TABLE IF EXISTS queue; DROP TABLE IF EXISTS proposals; DROP TABLE IF EXISTS progress; DELETE FROM made_from');
    db.prepare('INSERT INTO made_from VALUES (?)').run(proposals);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS queue (id INTEGER PRIMARY KEY, status TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS progress (night INTEGER, listing INTEGER, state TEXT NOT NULL, PRIMARY KEY (night, listing));
  `);
  db.exec(proposals);
  return db;
}
