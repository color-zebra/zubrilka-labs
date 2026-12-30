import pg from 'pg';
import { currentTenant } from '../context.ts';

pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

const pool = new pg.Pool({ user: 'klyuch_app', max: 10, connectionTimeoutMillis: 500, statement_timeout: 2000, idleTimeoutMillis: 0 });
pool.on('error', (error) => console.error(error.message));

export type Tx = pg.PoolClient;

/** Открыть все соединения заранее, а не под нагрузкой. */
export async function warm() {
  const all = await Promise.all(Array.from({ length: 10 }, () => pool.connect()));
  for (const client of all) client.release();
}

export const findTenants = async () => (await pool.query('SELECT id, host FROM tenants')).rows;

/** Транзакция от имени заказчика, чей запрос сейчас выполняется. Настройку база забудет вместе с транзакцией. */
export async function transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  const tenant = currentTenant();
  const tx = await pool.connect();
  try {
    await tx.query('BEGIN');
    await tx.query("SELECT set_config('app.tenant', $1, true)", [String(tenant)]);
    const result = await work(tx);
    await tx.query('COMMIT');
    return result;
  } catch (error) {
    await tx.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    tx.release();
  }
}
