import { createHash, randomBytes } from 'node:crypto';
import type { Request } from 'express';

/** Случайная строка, которую не угадать. Отдаём человеку, у себя не храним. */
export const newSecret = () => randomBytes(32).toString('base64url');

/** Её отпечаток. Храним его: по нему секрет узнают, но не восстановят. */
export const print = (secret: string) =>
  createHash('sha256').update(secret).digest('hex');

/** Одно значение из заголовка Cookie. */
export const cookie = (request: Request, name: string): string | undefined =>
  request.headers.cookie?.split('; ')
    .find((pair) => pair.startsWith(`${name}=`))?.slice(name.length + 1);
