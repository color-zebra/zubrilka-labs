import pg from 'pg';

/** Таблицы, где у каждой строки есть свой заказчик. Очередь заданий и список заказчиков общие, их здесь нет. */
const TABLES = [
  'hosts', 'flats', 'bookings', 'money_entries', 'extras', 'request_keys',
];

/** Команды SQL, которые велят базе самой не отдавать чужие строки этой таблицы. */
const protectTable = (table: string) => `
  ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
  CREATE POLICY own_rows ON ${table}
    USING (tenant_id = current_setting('app.tenant')::integer);
`;

/** Включает защиту при запуске сервера. Разрешено это только владельцу таблиц, поэтому соединение здесь отдельное. */
export async function protect() {
  const owner = new pg.Client({ user: 'klyuch_owner' });
  await owner.connect();
  try {
    // Сервер запускают много раз. Правила прошлого запуска снимаем, иначе база скажет: такое уже есть.
    const { rows } = await owner.query(
      "SELECT policyname, tablename FROM pg_policies WHERE schemaname = 'public'",
    );
    for (const { policyname, tablename } of rows) {
      await owner.query(`DROP POLICY "${policyname}" ON ${tablename}`);
    }
    for (const table of TABLES) await owner.query(protectTable(table));
  } finally {
    await owner.end();
  }
}
