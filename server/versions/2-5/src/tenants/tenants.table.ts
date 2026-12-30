import type { Tenant } from '../context.ts';
import type { Tx } from '../db/index.ts';

const FIELDS = 'id, name, phone, mail_from AS "mailFrom" FROM tenants';

export class TenantsTable {
  constructor(private readonly tx: Tx) {}

  async byId(id: number | null): Promise<Tenant | undefined> {
    const { rows } = await this.tx.query(`SELECT ${FIELDS} WHERE id = $1`, [id]);
    return rows[0];
  }

  /** host — имя сайта: gavan.localhost */
  async byHost(host: string): Promise<Tenant | undefined> {
    const { rows } = await this.tx.query(`SELECT ${FIELDS} WHERE host = $1`, [host]);
    return rows[0];
  }
}
