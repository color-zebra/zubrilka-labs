import type { Tx } from '../db/index.ts';

/** Коды из писем: у человека не больше одного живого. */
export class LoginCodesTable {
  constructor(private readonly tx: Tx) {}

  async insert(personId: number, code: string) {
    await this.tx.query(
      `INSERT INTO login_codes (person_id, code) VALUES ($1, $2)
       ON CONFLICT (person_id) DO UPDATE SET code = $2, tries = 0, created_at = now()`,
      [personId, code],
    );
  }

  /** Ещё одна попытка: счёт растёт до того, как мы сравнили код. */
  async addTry(personId: number): Promise<{ code: string; tries: number } | undefined> {
    const { rows } = await this.tx.query(
      `UPDATE login_codes SET tries = tries + 1
       WHERE person_id = $1 AND created_at > now() - interval '10 minutes'
       RETURNING code, tries`,
      [personId],
    );
    return rows[0];
  }

  async delete(personId: number) {
    await this.tx.query('DELETE FROM login_codes WHERE person_id = $1', [personId]);
  }
}
