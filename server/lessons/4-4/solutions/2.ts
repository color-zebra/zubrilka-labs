import { CALENDAR_MOVES } from '../limits.ts';

/** Скачивает файл по ссылке хозяина. left — сколько ещё переездов терпим. */
export async function download(link: string, left = CALENDAR_MOVES): Promise<string> {
  const answer = await open(new URL(link));
  const { location } = answer.headers;
  if (answer.statusCode! >= 300 && answer.statusCode! < 400 && location) {
    answer.destroy();
    if (left === 0) throw new Error('слишком много переездов');
    // Новый адрес проходит через тот же open, а значит, и через те же проверки.
    return download(new URL(location, link).href, left - 1);
  }
  const parts: Buffer[] = [];
  for await (const part of answer) parts.push(part);
  return Buffer.concat(parts).toString('utf8');
}
