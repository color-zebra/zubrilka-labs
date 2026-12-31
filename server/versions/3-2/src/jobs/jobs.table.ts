import type { Tx } from '../db/index.ts';

/** Виды отложенных дел и что для каждого нужно. */
export interface Payloads {
  /** Вернуть залог: номер строки из таблицы refunds. */
  refund: { refundId: number };
}
export type Kind = keyof Payloads;

export interface Job<K extends Kind = Kind> {
  id: number;
  kind: K;
  payload: Payloads[K];
  /** Сколько раз уже не вышло. */
  tries: number;
}

export class JobsTable {
  constructor(private readonly tx: Tx) {}

  /** Записать дело на потом. Транзакция не состоится — не будет и задания. */
  async add<K extends Kind>(kind: K, payload: Payloads[K]) {
    await this.tx.query(
      'INSERT INTO jobs (kind, payload) VALUES ($1, $2)',
      [kind, payload],
    );
  }

  /** Самое старое несделанное. Строка заперта до конца транзакции, запертые другими пропускаем. */
  async next(): Promise<Job | undefined> {
    const { rows } = await this.tx.query(
      `SELECT id, kind, payload, tries FROM jobs
       WHERE state = 'waiting'
       ORDER BY tries, id
       LIMIT 1
       FOR UPDATE SKIP LOCKED`,
    );
    return rows[0];
  }

  async markDone(id: number) {
    await this.tx.query("UPDATE jobs SET state = 'done' WHERE id = $1", [id]);
  }

  /** Не вышло: вернёмся к этому заданию позже. */
  async countTry(id: number, error: string) {
    await this.tx.query(
      'UPDATE jobs SET tries = tries + 1, last_error = $2 WHERE id = $1',
      [id, error],
    );
  }
}
