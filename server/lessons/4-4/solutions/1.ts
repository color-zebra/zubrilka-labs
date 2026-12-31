import dns from 'node:dns';
import type { LookupFunction } from 'node:net';
import { hasInternal } from './internal.ts';

/** Превращает имя в адреса и отказывает, если хоть один ведёт внутрь. */
const safeLookup: LookupFunction = (host, options, done) => {
  dns.lookup(host, { ...options, all: true }, (error, found) => {
    if (error) return done(error, []);
    if (hasInternal(found)) return done(new Error('внутренний адрес'), []);
    done(null, found);
  });
};

/** Открывает ссылку и ждёт, пока начнётся ответ. */
async function open(url: URL): Promise<http.IncomingMessage> {
  // Для числа вместо имени Node ничего не ищет, и safeLookup не позовут.
  if (!/[a-z]$/i.test(url.hostname)) throw new Error('в ссылке не имя, а число');
  const request = http.get(url, { lookup: safeLookup });
  const [answer] = await once(request, 'response');
  // Обрыв посреди ответа увидит тот, кто его читает.
  request.on('error', () => {});
  return answer;
}

// calendars/calendars.controller.ts
/** Хозяин даёт ссылку на свой календарь с другого сайта: { url }. Отвечаем, какие дни там заняты. */
@Post()
@HttpCode(200)
async read(@Req() request: Request, @Body() body: { url: string }) {
  await whoCame(request);
  const days = await download(body.url).then(readDays).catch((error) => {
    // Подробности — в журнал, для своих.
    console.log(`Календарь ${body.url}: ${error.message}`);
  });
  if (!days) throw new Refusal(422, 'Не получилось прочитать календарь. Проверьте ссылку');
  return { days };
}
