import { scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { step } from './trace.ts';

const count = promisify(scrypt) as (password: string, salt: string, length: number, options: object) => Promise<Buffer>;

/**
 * Сверить пароль с отпечатком: это четверть секунды счёта, зато украденные отпечатки не подобрать. В курсе p = 5, но
 * процессор машины, где снимали, быстрее, и те же четверть секунды выходят при семи.
 */
export async function isPassword(password: string, salt: string, hash: string) {
  const made = await step('scrypt', () => count(password, salt, 32, { N: 16384, r: 8, p: 7 }));
  return timingSafeEqual(made, Buffer.from(hash, 'hex'));
}
