import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const slow = promisify(scrypt) as (password: string, salt: string, length: number) => Promise<Buffer>;

/** Подходит ли пароль. stored — соль и отпечаток через двоеточие. */
export async function fits(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(await slow(password, salt, 32), Buffer.from(hash, 'hex'));
}

/** Для почты, которой у нас нет: сверяем так же долго, чтобы по времени было не понять. */
export const NOBODY = `0000000000000000:${'00'.repeat(32)}`;

/** Соль и отпечаток нового пароля. */
export async function hash(password: string): Promise<string> {
  const salt = randomBytes(8).toString('hex');
  return `${salt}:${(await slow(password, salt, 32)).toString('hex')}`;
}
