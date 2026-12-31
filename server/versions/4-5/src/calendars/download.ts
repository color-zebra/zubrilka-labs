import { CALENDAR_BYTES, CALENDAR_MOVES, CALENDAR_SECONDS } from '../limits.ts';
import { hasInternal } from './internal.ts';
import type { LookupFunction } from 'node:net';
import dns from 'node:dns';
import { once } from 'node:events';
import http from 'node:http';

/** Открывает ссылку и ждёт, пока начнётся ответ. Сработал signal — соединение рвётся, где бы мы ни были. */
async function open(url: URL, signal: AbortSignal): Promise<http.IncomingMessage> {
  // Для числа вместо имени Node ничего не ищет, и safeLookup не позовут.
  if (!/[a-z]$/i.test(url.hostname)) throw new Error('в ссылке не имя, а число');
  const request = http.get(url, { lookup: safeLookup, signal });
  const [answer] = await once(request, 'response');
  // Обрыв посреди ответа увидит тот, кто его читает.
  request.on('error', () => {});
  return answer;
}

/** Скачивает файл по ссылке хозяина. left — сколько ещё переездов терпим, signal — один срок на всё. */
export async function download(
  link: string,
  left = CALENDAR_MOVES,
  signal = AbortSignal.timeout(CALENDAR_SECONDS * 1000),
): Promise<string> {
  const answer = await open(new URL(link), signal);
  const { location } = answer.headers;
  if (answer.statusCode! >= 300 && answer.statusCode! < 400 && location) {
    answer.destroy();
    if (left === 0) throw new Error('слишком много переездов');
    // Новый адрес проходит через тот же open, а значит, и через те же проверки.
    return download(new URL(location, link).href, left - 1, signal);
  }
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of answer) {
    size += part.length;
    if (size > CALENDAR_BYTES) throw new Error('файл слишком большой');
    parts.push(part);
  }
  return Buffer.concat(parts).toString('utf8');
}

/** Превращает имя в адреса и отказывает, если хоть один ведёт внутрь. */
const safeLookup: LookupFunction = (host, options, done) => {
  dns.lookup(host, { ...options, all: true }, (error, found) => {
    if (error) return done(error, []);
    if (hasInternal(found)) return done(new Error('внутренний адрес'), []);
    done(null, found);
  });
};
