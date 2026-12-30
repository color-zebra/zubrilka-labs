import type { Tx } from '../db/index.ts';
import type { Note } from './note.ts';

export interface Staff {
  id: number;
  company_id: number;
  /** Номер человека в его компании. */
  subject: string;
  name: string;
  email: string;
  department: string;
  /** Сотрудник, руководитель отдела, финансовый директор. */
  role: 'employee' | 'approver' | 'finance';
}

export class StaffTable {
  constructor(private readonly tx: Tx) {}

  /** Номер компании по её подписи. */
  async companyOf(issuer: string): Promise<number | undefined> {
    const { rows } = await this.tx.query('SELECT id FROM companies WHERE issuer = $1', [issuer]);
    return rows[0]?.id;
  }

  async find(id: number): Promise<Staff | undefined> {
    const { rows } = await this.tx.query('SELECT * FROM staff WHERE id = $1', [id]);
    return rows[0];
  }

  async byEmail(email: string): Promise<Staff | undefined> {
    const { rows } = await this.tx.query('SELECT * FROM staff WHERE email = $1', [email]);
    return rows[0];
  }

  async create(companyId: number, note: Note): Promise<Staff> {
    const { rows } = await this.tx.query(
      `INSERT INTO staff (company_id, subject, name, email, department)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [companyId, note.sub, note.name, note.email, note.department],
    );
    return rows[0];
  }

  /** Номер не повторяется только внутри одной компании, поэтому ищем по паре. */
  async bySubject(companyId: number, subject: string): Promise<Staff | undefined> {
    const { rows } = await this.tx.query(
      'SELECT * FROM staff WHERE company_id = $1 AND subject = $2', [companyId, subject],
    );
    return rows[0];
  }

  async refresh(id: number, note: Note): Promise<Staff> {
    const { rows } = await this.tx.query(
      'UPDATE staff SET name = $2, email = $3 WHERE id = $1 RETURNING *',
      [id, note.name, note.email],
    );
    return rows[0];
  }
}
