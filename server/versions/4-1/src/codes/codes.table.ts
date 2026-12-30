import type { Tx } from '../db/index.ts';

export class CodesTable {
  constructor(private readonly tx: Tx) {}

  /** Новый код для номера. Прежние больше не действуют. */
  async insert(phone: string, code: string) {
    await this.tx.query(
      `INSERT INTO codes (phone, code) VALUES ($1, $2)
       ON CONFLICT (phone) DO UPDATE SET code = $2, tries = 0, created_at = now()`,
      [phone, code],
    );
  }

  /** Ещё одна попытка: счёт растёт до того, как мы сравнили код. */
  async addTry(phone: string): Promise<{ code: string; tries: number } | undefined> {
    const { rows } = await this.tx.query(
      `UPDATE codes SET tries = tries + 1
       WHERE phone = $1 AND created_at > now() - interval '10 minutes'
       RETURNING code, tries`,
      [phone],
    );
    return rows[0];
  }

  async delete(phone: string) {
    await this.tx.query('DELETE FROM codes WHERE phone = $1', [phone]);
  }
}
