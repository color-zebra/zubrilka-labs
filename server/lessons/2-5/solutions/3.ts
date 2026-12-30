/** Команды SQL, которые велят базе самой не отдавать чужие строки этой таблицы. */
const protectTable = (table: string) => `
  ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
  CREATE POLICY own_rows ON ${table}
    USING (tenant_id = current_setting('app.tenant')::integer);
`;

// db/db.ts
import { current } from '../context.ts';

const pool = new pg.Pool({
  // Не владелец таблиц: владельца строковая защита пропускает.
  user: 'klyuch_app',
  max: 10,
  connectionTimeoutMillis: 3000,
});

export const transaction = <T>(work: (tx: Tx) => Promise<T>): Promise<T> =>
  withoutTenant(async (tx) => {
    // true — настройка забудется вместе с концом транзакции.
    await tx.query("SELECT set_config('app.tenant', $1, true)", [
      current().tenant.id,
    ]);
    return work(tx);
  });
