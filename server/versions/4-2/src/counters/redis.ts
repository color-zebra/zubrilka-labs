import { Redis } from 'ioredis';
import { COUNTER_LIMIT } from '../limits.ts';

export const REDIS = 'REDIS';

/** Redis один на все копии сервера. Не ответил за COUNTER_LIMIT миллисекунд — команда кончается ошибкой. */
export const redis = () => {
  const client = new Redis(process.env.REDIS_URL!, {
    maxRetriesPerRequest: null,
    retryStrategy: () => 200,
    commandTimeout: COUNTER_LIMIT,
  });
  // Без этой строки пакет писал бы в журнал о каждой попытке.
  client.on('error', () => {});
  return client;
};
