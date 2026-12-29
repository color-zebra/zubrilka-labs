import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import pg from 'pg';
import { log } from './log.ts';
import { step } from './trace.ts';

pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

/** Сроки «Ключа» после 28 мая: полсекунды на свободное соединение, две секунды на запрос. */
const SIZE = 10;
const connections = new pg.Pool({ max: SIZE, statement_timeout: 2000, connectionTimeoutMillis: 500, idleTimeoutMillis: 0 });
connections.on('error', (error) => log('WARN', 'db', `connection lost: ${error.message}`));

/** «UPDATE guests», «SELECT flats»: что за запрос, видно и без его текста. */
function nameOf(text: string) {
  const [, verb] = /^\s*(\w+)/.exec(text)!;
  const [, table] = /(?:FROM|INTO|UPDATE)\s+([a-z_]+)/.exec(text) ?? [];
  return `db ${verb} ${table ?? ''}`.trim();
}

/** Тот же пул, что в практикуме, но каждый запрос записан двумя шагами: ждал соединение, ждал базу. */
export const pool = {
  get busy() {
    return connections.totalCount - connections.idleCount;
  },
  get waitingCount() {
    return connections.waitingCount;
  },
  /** Открыть все соединения заранее, а не под нагрузкой. */
  async warm() {
    const all = await Promise.all(Array.from({ length: SIZE }, () => connections.connect()));
    for (const client of all) client.release();
  },
  connect: () => step('db connect', () => connections.connect()),
  async query(text: string, values?: unknown[]) {
    const client = await pool.connect();
    try {
      const result = await step(nameOf(text), () => client.query(text, values));
      client.release();
      return result;
    } catch (error) {
      // Так же поступает и сам pg: после ошибки соединение закрывает.
      client.release(error as Error);
      throw error;
    }
  },
};

export const TODAY = '2031-08-14';

/** Ответ на ошибку: не успели — 503 «попробуйте позже», остальное — 500. Что случилось, попадёт в строку журнала. */
export function sendError(response: Response, error: Error & { getStatus?: () => number }) {
  const status = error.getStatus?.() ?? (/timeout/i.test(error.message) ? 503 : 500);
  response.locals.error = error.message;
  if (response.headersSent) return response.destroy();
  const message = { 503: 'Сейчас много людей, попробуйте позже', 500: 'Ошибка сервера' }[status] ?? error.message;
  response.status(status).json({ message });
}

@Catch()
export class DatabaseErrors implements ExceptionFilter {
  catch(error: Error, host: ArgumentsHost) {
    sendError(host.switchToHttp().getResponse<Response>(), error);
  }
}
