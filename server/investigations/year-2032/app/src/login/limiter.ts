import { redis } from '../db/redis.ts';

/** Не больше двадцати неверных паролей с одного адреса за десять минут, потом пауза. */
const LIMIT = 20;
const WINDOW = 10 * 60;
const keyOf = (address: string) => `login:address:${address}`;

/** Берёт одну попытку. false — попытки у этого адреса кончились. */
export async function takeAttempt(address: string) {
  const count = await redis.incr(keyOf(address));
  if (count === 1) await redis.expire(keyOf(address), WINDOW);
  return count <= LIMIT;
}

/** Пароль верный: возвращаем попытку, чтобы большой офис не тратил предел на обычные входы. */
export async function returnAttempt(address: string) {
  const count = Number(await redis.get(keyOf(address)));
  await redis.set(keyOf(address), count - 1);
}
