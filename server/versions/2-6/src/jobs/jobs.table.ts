import { current } from '../context.ts';
import type { Tx } from '../db/index.ts';

export interface Letter {
  to: string;
  text: string;
}

export interface Job {
  id: number;
  tenantId: number | null;
  payload: Letter;
}

/** Записывает задание «отправить письмо» и чьё оно. Транзакция не состоится — не будет и задания. */
export async function addJob(tx: Tx, kind: 'mail', payload: Letter) {
  await tx.query(
    'INSERT INTO jobs (tenant_id, kind, payload) VALUES ($1, $2, $3)',
    [current().tenant.id, kind, payload],
  );
}

/** Берёт одно задание и запирает его: вторая копия сервера возьмёт другое. */
export async function takeJob(tx: Tx): Promise<Job | undefined> {
  const { rows } = await tx.query(
    `SELECT id, tenant_id AS "tenantId", payload FROM jobs
     WHERE NOT done
     ORDER BY tries, id
     LIMIT 1
     FOR UPDATE SKIP LOCKED`,
  );
  return rows[0];
}

export async function finishJob(tx: Tx, id: number, done: boolean) {
  await tx.query(
    'UPDATE jobs SET done = $2, tries = tries + 1 WHERE id = $1',
    [id, done],
  );
}
