import type { Tx } from '../db/index.ts';
import { newSecret } from '../secrets.ts';

export interface Invite {
  code: string;
  /** Кто пригласил. */
  person_id: number;
  /** Кого. */
  email: string;
}

export class InvitesTable {
  constructor(private readonly tx: Tx) {}

  async insert(personId: number, email: string): Promise<string> {
    const code = newSecret();
    await this.tx.query(
      'INSERT INTO invites (code, person_id, email) VALUES ($1, $2, $3)', [code, personId, email],
    );
    return code;
  }

  async find(code: string): Promise<Invite | undefined> {
    const { rows } = await this.tx.query(
      'SELECT code, person_id, email FROM invites WHERE code = $1', [code],
    );
    return rows[0];
  }

  /** Кого пригласил этот человек. */
  async of(personId: number): Promise<{ email: string }[]> {
    const { rows } = await this.tx.query(
      'SELECT email FROM invites WHERE person_id = $1 ORDER BY created_at DESC LIMIT 100', [personId],
    );
    return rows;
  }
}
