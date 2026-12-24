import { Controller, Get } from '@nestjs/common';
import pg from 'pg';

// Дату без времени отдаём строкой, как её хранит база: '2029-09-20'.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

/** Соединения с базой, общие для всех запросов. Адрес и пароль приходят из переменных окружения. */
export const pool = new pg.Pool({ max: 10 });

// Команда lab start пересоздаёт базу и рвёт соединения. Без этой строки сервер бы упал.
pool.on('error', (error) => console.warn(`Соединение с базой оборвалось: ${error.message}`));

/** Выполняет work одной транзакцией: ошибка внутри отменяет всё, что он успел. */
export async function transaction<T>(
  work: (client: pg.PoolClient) => Promise<T>,
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/** «Сегодня» в истории курса. */
export const TODAY = '2029-09-11';

@Controller('pool')
export class PoolController {
  /** Сколько соединений открыто, сколько свободно, сколько запросов ждёт в очереди и сколько секунд работает сервер. */
  @Get()
  state() {
    return {
      total: pool.totalCount,
      idle: pool.idleCount,
      waiting: pool.waitingCount,
      uptime: Number(process.uptime().toFixed(1)),
    };
  }
}
