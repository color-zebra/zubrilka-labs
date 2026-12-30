import { Redis } from 'ioredis';

export const REDIS = 'REDIS';

/** Redis один на все копии сервера. Пропала связь — пробуем снова пять раз в секунду. */
export const redis = () => {
  const client = new Redis(process.env.REDIS_URL!, {
    maxRetriesPerRequest: null,
    retryStrategy: () => 200,
  });
  // Без этой строки пакет писал бы в журнал о каждой попытке.
  client.on('error', () => {});
  return client;
};
