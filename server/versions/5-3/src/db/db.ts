import pg from 'pg';

// Дату без времени отдаём строкой, как её хранит база: '2032-02-02'.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);
// Деньги лежат в базе целыми копейками, bigint. Наши суммы в обычное число помещаются с большим запасом.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

/** Соединения с базой. Адрес и пароль приходят из переменных окружения. */
const pool = new pg.Pool({
  max: 10,
  connectionTimeoutMillis: 3000,
  // Под этим именем процесс виден в самой базе.
  application_name: process.env.WORKER ? 'worker' : 'server',
});
// Команда lab start пересоздаёт базу и рвёт соединения. Без этих строк сервер бы упал: за свободные
// соединения отвечает пул, а за занятое — тот, кто его взял.
const onBreak = (error: Error) => {
  console.warn(`Соединение с базой оборвалось: ${error.message}`);
};
pool.on('error', onBreak);

/** Открытая транзакция: всё, что сделано через неё, случится разом или не случится вовсе. */
export type Tx = pg.PoolClient;

export async function transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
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

/**
 * Шаг внутри транзакции, который может не выйти. Без этой обёртки после первой же ошибки база
 * отвергла бы и всё остальное. С ней отменяется только сам шаг, а ошибка летит дальше: поймайте её.
 */
export async function attempt<T>(tx: Tx, step: () => Promise<T>): Promise<T> {
  await tx.query('SAVEPOINT attempt');
  try {
    return await step();
  } catch (error) {
    await tx.query('ROLLBACK TO SAVEPOINT attempt');
    throw error;
  }
}

/** Отвечает ли база. */
export const ping = () => pool.query('SELECT 1');
