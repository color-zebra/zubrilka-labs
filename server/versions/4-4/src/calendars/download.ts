import { once } from 'node:events';
import http from 'node:http';

/** Открывает ссылку и ждёт, пока начнётся ответ. */
async function open(url: URL): Promise<http.IncomingMessage> {
  const request = http.get(url);
  const [answer] = await once(request, 'response');
  // Обрыв посреди ответа увидит тот, кто его читает.
  request.on('error', () => {});
  return answer;
}

/** Скачивает файл по ссылке хозяина. */
export async function download(link: string): Promise<string> {
  const answer = await open(new URL(link));
  const parts: Buffer[] = [];
  for await (const part of answer) parts.push(part);
  return Buffer.concat(parts).toString('utf8');
}
