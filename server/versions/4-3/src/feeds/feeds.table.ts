import type { Tx } from '../db/index.ts';
import { newSecret, print } from '../secrets.ts';

/** Ссылки на календарь: кто знает ссылку, тот видит поездки без входа. */
export class FeedsTable {
  constructor(private readonly tx: Tx) {}

  /** Новая ссылка. Секрет покажем один раз. */
  async give(personId: number): Promise<string> {
    const secret = newSecret();
    await this.tx.query(
      'INSERT INTO feeds (id, person_id) VALUES ($1, $2)',
      [print(secret), personId],
    );
    return secret;
  }

  async ownerOf(secret: string): Promise<number | undefined> {
    const { rows } = await this.tx.query(
      'SELECT person_id FROM feeds WHERE id = $1', [print(secret)],
    );
    return rows[0]?.person_id;
  }

  /** Закрывает все ссылки человека. Новую он возьмёт в кабинете. */
  async closeAll(personId: number) {
    await this.tx.query('DELETE FROM feeds WHERE person_id = $1', [personId]);
  }
}
