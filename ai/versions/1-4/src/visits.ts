// Просмотры: жилец записался посмотреть квартиру. И предложения: что ассистент хочет сделать, а человек ещё не подтвердил.
// База учебная и живёт в памяти: сервер запустился заново — просмотры снова как в начале.
import { DatabaseSync } from 'node:sqlite';

export const db = new DatabaseSync(':memory:');
db.exec(`
  CREATE TABLE visits (id INTEGER PRIMARY KEY, user TEXT, address TEXT, day TEXT, status TEXT);
  CREATE TABLE proposals (id INTEGER PRIMARY KEY, user TEXT, visit INTEGER, status TEXT DEFAULT 'waiting');
  INSERT INTO visits VALUES
    (501, 'lida', 'Садовая, 7, квартира 18', '14 января, 18:30', 'planned'),
    (502, 'timur', 'ЖК «Сокол», квартира 90', '15 января, 12:00', 'planned'),
    (503, 'nina', 'Речная, 22, квартира 4', '15 января, 19:00', 'planned');
`);

export interface Visit {
  id: number;
  address: string;
  day: string;
  status: 'planned' | 'cancelled';
}

/** Просмотр этого человека, который ещё не отменён. */
export const plannedVisit = (user: string) =>
  db.prepare(`SELECT id, address, day, status FROM visits WHERE user = ? AND status = 'planned'`).get(user) as Visit | undefined;

export const cancelVisit = (id: number) => db.prepare(`UPDATE visits SET status = 'cancelled' WHERE id = ?`).run(id);

/** Записывает предложение отменить просмотр и возвращает его номер. Сам просмотр не меняется. */
export const propose = (user: string, visit: number) => Number(db.prepare('INSERT INTO proposals (user, visit) VALUES (?, ?)').run(user, visit).lastInsertRowid);

/** Страница «Мои просмотры» на сайте. */
export const myVisits = (user: string) => ({
  visits: db.prepare('SELECT id, address, day, status FROM visits WHERE user = ?').all(user),
  proposals: db.prepare('SELECT id, visit, status FROM proposals WHERE user = ?').all(user),
});
