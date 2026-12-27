import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import pg from 'pg';

// Дату без времени отдаём строкой, как её хранит база: '2031-07-09'.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

/** Соединения с базой, общие для всех запросов. Адрес и пароль приходят из переменных окружения. */
export const pool = new pg.Pool({
  max: 10,
  statement_timeout: 2000,
  connectionTimeoutMillis: 1000,
});

// Команда lab start пересоздаёт базу и рвёт соединения. Без этой строки сервер бы упал.
pool.on('error', (error) => console.warn(`Соединение с базой оборвалось: ${error.message}`));

/** «Сегодня» в истории курса. */
export const TODAY = '2031-07-07';

/** База не ответила вовремя — человек получает 503 «попробуйте позже», а не 500. */
@Catch()
export class DatabaseErrors implements ExceptionFilter {
  catch(error: Error & { code?: string; getStatus?: () => number }, host: ArgumentsHost) {
    // Человек ушёл посреди ответа или посреди загрузки: отвечать некому, и ошибки тут нет.
    if (error.code === 'ERR_STREAM_PREMATURE_CLOSE' || error.message === 'aborted') return;
    const response = host.switchToHttp().getResponse<Response>();
    const late = /timeout/i.test(error.message);
    const status = error.getStatus?.() ?? (late ? 503 : 500);
    if (status === 500) console.error(error);
    if (response.headersSent) return response.destroy();
    response.status(status).json({ message: status === 500 ? 'Ошибка сервера' : error.message });
  }
}
