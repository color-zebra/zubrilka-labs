import { Redis } from 'ioredis';

/** Общая память четырёх копий: сессии и счётчики. Не ответил за 200 мс — не ждём. */
export const redis = new Redis({ host: 'redis', commandTimeout: 200 });
redis.on('error', (error) => console.error(error.message));
