import { current } from '../context.ts';
import pg from 'pg';

// Дату без времени отдаём строкой, как её хранит база: '2031-11-24'.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

/** Соединения с базой. Адрес и пароль приходят из переменных окружения. */
const pool = new pg.Pool({
  // Не владелец таблиц: владельца строковая защита пропускает.
  user: 'klyuch_app',
  max: 10,
  connectionTimeoutMillis: 3000,
});
// Команда lab start пересоздаёт базу и рвёт соединения. Без этих строк сервер бы упал: за свободные
// соединения отвечает пул, а за занятое — тот, кто его взял.
const onBreak = (error: Error) => {
  console.warn(`Соединение с базой оборвалось: ${error.message}`);
};
pool.on('error', onBreak);

/** Открытая транзакция: всё, что сделано через неё, случится разом или не случится вовсе. */
export type Tx = pg.PoolClient;

/** Транзакция без заказчика. Нужна тому немногому, что у всех общее: списку заказчиков и очереди заданий. */
export async function withoutTenant<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  const tx = await pool.connect();
  tx.on('error', onBreak);
  try {
    await tx.query('BEGIN');
    const result = await work(tx);
    await tx.query('COMMIT');
    return result;
  } catch (error) {
    await tx.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    tx.off('error', onBreak);
    tx.release();
  }
}

/** Транзакция от имени заказчика, чей запрос сейчас выполняется. */
export const transaction = <T>(work: (tx: Tx) => Promise<T>): Promise<T> =>
  withoutTenant(async (tx) => {
    // true — настройка забудется вместе с концом транзакции.
    await tx.query("SELECT set_config('app.tenant', $1, true)", [
      current().tenant.id,
    ]);
    return work(tx);
  });

/** Отвечает ли база. */
export const ping = () => pool.query('SELECT 1');
