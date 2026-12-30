import pg from 'pg';
import { currentTenant } from '../context.ts';
import { step } from '../trace.ts';

pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

const pool = new pg.Pool({ user: 'klyuch_app', max: 10, connectionTimeoutMillis: 500, statement_timeout: 2000, idleTimeoutMillis: 0 });
pool.on('error', (error) => console.error(error.message));

export interface Tx {
  query(text: string, values?: unknown[]): Promise<{ rows: any[] }>;
}

/** Как шаг называется в трассе: команда и таблица, без текста запроса. */
const nameOf = (text: string) => `db ${text.trim().split(/\s/)[0]} ${/\b(?:FROM|INTO|UPDATE)\s+(\w+)/.exec(text)?.[1] ?? ''}`.trim();

/** Открыть все соединения заранее, а не под нагрузкой. */
export async function warm() {
  const all = await Promise.all(Array.from({ length: 10 }, () => pool.connect()));
  for (const client of all) client.release();
}

export const findTenants = async () => (await pool.query('SELECT id, host FROM tenants')).rows;

/** Транзакция от имени заказчика, чей запрос сейчас выполняется. Настройку база забудет вместе с транзакцией. */
export async function transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  const tenant = currentTenant();
  const client = await step('db connect', () => pool.connect());
  const tx: Tx = { query: (text, values) => step(nameOf(text), () => client.query(text, values)) };
  try {
    await tx.query('BEGIN');
    await step(`db set app.tenant = ${tenant}`, () => client.query("SELECT set_config('app.tenant', $1, true)", [String(tenant)]));
    const result = await work(tx);
    await tx.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/** Что помнят свободные соединения между запросами: какой заказчик на каждом назван. */
export async function askConnections() {
  const all = await Promise.all(Array.from({ length: pool.idleCount }, () => pool.connect()));
  try {
    return await Promise.all(all.map(async (client) => (await client.query("SELECT pg_backend_pid() AS pid, coalesce(current_setting('app.tenant', true), '') AS tenant")).rows[0]));
  } finally {
    for (const client of all) client.release();
  }
}
