/** Где живёт Redis и как быть, если связь пропала: пробовать снова пять раз в секунду, пока не вернётся. */
export const connection = {
  url: process.env.REDIS_URL,
  maxRetriesPerRequest: null,
  retryStrategy: () => 200,
};
