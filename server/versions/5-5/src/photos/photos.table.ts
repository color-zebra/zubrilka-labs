import type { Tx } from '../db/index.ts';

export interface Photo {
  id: number;
  flat_id: number;
  /** Имя файла в хранилище. */
  key: string;
  /** Какое по счёту на странице. */
  place: number;
  /** Ждём файл, проверяем, показано, удалено. */
  status: 'waiting' | 'checking' | 'shown' | 'gone';
  /** Номер фото, которое это заменит, когда пройдёт проверку. */
  replaces: number | null;
}

export class PhotosTable {
  constructor(private readonly tx: Tx) {}

  /** Новое фото ждёт файла. Встаёт в конец, а если заменяет old — на его место. */
  async insert(flatId: number, key: string, old?: Photo): Promise<Photo> {
    const { rows } = await this.tx.query(
      `INSERT INTO photos (flat_id, key, place, replaces)
       VALUES ($1, $2, coalesce($3, (SELECT coalesce(max(place), 0) + 1 FROM photos WHERE flat_id = $1)), $4)
       RETURNING *`,
      [flatId, key, old?.place, old?.id],
    );
    return rows[0];
  }

  async find(id: number): Promise<Photo | undefined> {
    const { rows } = await this.tx.query('SELECT * FROM photos WHERE id = $1', [id]);
    return rows[0];
  }

  /** Что видят гости, по порядку. */
  async findShown(flatId: number): Promise<Photo[]> {
    const { rows } = await this.tx.query(
      "SELECT * FROM photos WHERE flat_id = $1 AND status = 'shown' ORDER BY place, id", [flatId],
    );
    return rows;
  }

  /** Файл на месте, проверяем. false — это фото файла уже не ждёт. */
  async startCheck(id: number): Promise<boolean> {
    const { rowCount } = await this.tx.query(
      "UPDATE photos SET status = 'checking' WHERE id = $1 AND status = 'waiting'", [id],
    );
    return rowCount === 1;
  }

  /** Показать гостям. key — если файл теперь лежит под другим именем. Удалённое, пока его проверяли, не вернётся. */
  async show(id: number, key?: string) {
    await this.tx.query(
      "UPDATE photos SET status = 'shown', key = coalesce($2, key) WHERE id = $1 AND status <> 'gone'", [id, key],
    );
  }

  /** Гости его больше не видят, а строка пока остаётся: по ней найдём файл. */
  async markGone(id: number) {
    await this.tx.query("UPDATE photos SET status = 'gone' WHERE id = $1", [id]);
  }

  async delete(id: number) {
    await this.tx.query('DELETE FROM photos WHERE id = $1', [id]);
  }
}
