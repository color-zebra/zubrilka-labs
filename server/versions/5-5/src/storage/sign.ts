import { createHash, createHmac } from 'node:crypto';

const { STORAGE_KEY = '', STORAGE_SECRET = '' } = process.env;
const REGION = 'garage';

const hmac = (key: string | Buffer, text: string) => createHmac('sha256', key).update(text).digest();
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
/** Как encodeURIComponent, но прячет ещё пять знаков: так просит S3. */
export const encode = (text: string) =>
  encodeURIComponent(text).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);

/**
 * Подпись S3, версия 4. Возвращает адрес, который и есть пропуск: метод, путь, срок и названные заголовки
 * вошли в подпись, и поменять в них ничего нельзя. Пароля от хранилища в адресе нет.
 */
export function sign(
  method: string, base: string, path: string, seconds: number,
  { headers = {}, params = {} }: { headers?: Record<string, string>; params?: Record<string, string> } = {},
): string {
  const { host, origin } = new URL(base);
  const when = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = when.slice(0, 8);
  const scope = `${day}/${REGION}/s3/aws4_request`;
  const signed: Record<string, string> = { host, ...headers };
  const names = Object.keys(signed).sort();
  const all: Record<string, string> = {
    ...params, 'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${STORAGE_KEY}/${scope}`,
    'X-Amz-Date': when, 'X-Amz-Expires': String(seconds), 'X-Amz-SignedHeaders': names.join(';'),
  };
  const query = Object.keys(all).sort().map((name) => `${encode(name)}=${encode(all[name])}`).join('&');
  const request = [
    method, path, query, ...names.map((name) => `${name}:${signed[name]}`), '', names.join(';'), 'UNSIGNED-PAYLOAD',
  ].join('\n');
  const text = ['AWS4-HMAC-SHA256', when, scope, hash(request)].join('\n');
  const key = [day, REGION, 's3', 'aws4_request'].reduce<string | Buffer>(hmac, `AWS4${STORAGE_SECRET}`);
  return `${origin}${path}?${query}&X-Amz-Signature=${hmac(key, text).toString('hex')}`;
}
