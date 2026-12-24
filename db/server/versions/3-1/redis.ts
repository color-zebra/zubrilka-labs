import { setTimeout as sleep } from 'node:timers/promises';
import { createClient } from 'redis';

/** Соединение с Redis, одно на весь сервер. */
export const redis = createClient({
  url: process.env.REDIS_URL,
  // Соединения нет — команда сразу отвечает ошибкой, а не ждёт, пока Redis вернётся.
  disableOfflineQueue: true,
  socket: { reconnectStrategy: () => 1000 },
});

// Без этой строки обрыв соединения уронил бы сервер.
redis.on('error', () => {});
redis.connect().catch(() => {});

/** Ответ Redis, если он успел за 200 мс. Опоздал или ошибся — null, как будто ключа нет. */
export function quickly<T>(answer: Promise<T>) {
  return Promise.race([answer, sleep(200, null)]).catch(() => null);
}
