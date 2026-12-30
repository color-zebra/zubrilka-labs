import type { Tx } from '../db/index.ts';

/** Ключи запросов: под каким ключом что просили и что ответили. */
export class KeysTable {
  constructor(private readonly tx: Tx, private readonly tenant: number) {}

  /** Записывает ключ и саму просьбу. false — такой ключ уже записан. */
  async take(key: string, request: object): Promise<boolean> {
    const { rowCount } = await this.tx.query(
      `INSERT INTO request_keys (tenant_id, key, request) VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [this.tenant, key, request],
    );
    return rowCount === 1;
  }

  async find(key: string): Promise<{ request: object; answer: any } | undefined> {
    const { rows } = await this.tx.query(
      'SELECT request, answer FROM request_keys WHERE tenant_id = $1 AND key = $2',
      [this.tenant, key],
    );
    return rows[0];
  }

  async saveAnswer(key: string, answer: object) {
    await this.tx.query(
      'UPDATE request_keys SET answer = $3 WHERE tenant_id = $1 AND key = $2',
      [this.tenant, key, answer],
    );
  }
}
