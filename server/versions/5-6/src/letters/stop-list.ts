import type { Tx } from '../db/index.ts';

/** Кому больше не писать. kind: 'news' — не слать рассылки, 'all' — не слать ничего. */
export class StopList {
  constructor(private readonly tx: Tx) {}

  /** Второй раз то же самое — не ошибка. */
  async add(email: string, kind: 'news' | 'all', reason: string) {
    await this.tx.query(
      'INSERT INTO do_not_mail (email, kind, reason) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [email, kind, reason],
    );
  }

  /** Просили ли не слать на этот адрес письма такого вида. */
  async has(email: string, kind: 'booked' | 'news'): Promise<boolean> {
    const { rowCount } = await this.tx.query(
      "SELECT 1 FROM do_not_mail WHERE email = $1 AND kind IN ($2, 'all')", [email, kind],
    );
    return rowCount !== 0;
  }
}
