// Сервер «Ключа»: адреса и ответы. Сами функции — в соседних файлах.
import { createServer, type IncomingMessage } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { answerOnce } from './cache.ts';
import { checkJudge, checkRelease } from './evals.ts';
import { refreshIndex } from './indexer.ts';
import { allCalls, logged } from './journal.ts';
import { nightReport, startNight } from './night.ts';
import { checkSearch } from './recall.ts';
import { mcp } from './mcp.ts';
import { dailyReport } from './report.ts';
import { parseByRoute } from './route.ts';
import { search } from './search.ts';
import { settings } from './settings.ts';
import { confirmCancel } from './tool-cancel.ts';
import { userOf } from './users.ts';
import { myVisits } from './visits.ts';

async function readBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

/** Индекс строится при запуске. Не вышло — например, модель ещё не скачана — пробуем снова при следующем вопросе. */
let index: Promise<unknown> | null = null;
function indexReady() {
  index ??= refreshIndex().then(
    ({ added, removed }) => console.log(`Индекс готов: добавлено ${added}, удалено ${removed}`),
    (error) => {
      index = null;
      throw error;
    },
  );
  return index;
}

/** Человек ждёт индекс не дольше срока. Не дождался — поиск возьмёт то, что в индексе есть, а упадёт и он — ответит сотрудник. Вместе это не дольше двух сроков. */
const indexInTime = () => Promise.race([indexReady(), sleep(settings.timeoutMs, undefined, { ref: false })]).catch((error) => console.error('Индекс не готов:', error.message));

const queryOf = (request: IncomingMessage) => new URL(request.url!, 'http://klyuch').searchParams;

type Handler = (request: IncomingMessage) => Promise<unknown>;

const routes: Record<string, Handler> = {
  'GET /health': async () => ({ ok: true }),
  'POST /ask': async (request) => {
    await indexInTime();
    const { question } = await readBody(request);
    return answerOnce(question, userOf(request));
  },
  'GET /search': async (request) => {
    await indexReady();
    const found = await search(queryOf(request).get('q') ?? '', userOf(request));
    return found.map(({ text, score }) => ({ text, score }));
  },
  'GET /search/check': async (request) => {
    await indexReady();
    return checkSearch(queryOf(request).has('words'));
  },
  'GET /evals/judge': async () => checkJudge(),
  'GET /evals/release': async () => checkRelease(),
  'GET /visits': async (request) => myVisits(userOf(request).id),
  'POST /visits/confirm': async (request) => ({ cancelled: confirmCancel((await readBody(request)).proposal, userOf(request)) }),
  'POST /night/start': async (request) => startNight(Boolean((await readBody(request)).fresh)),
  'GET /night': async () => nightReport(),
  'POST /index/refresh': async () => {
    await indexReady();
    return refreshIndex();
  },
  'POST /listings/parse': async (request) => {
    const { text } = await readBody(request);
    return logged('разбор объявления', () => parseByRoute(text));
  },
  'GET /bill': async () => ({ hour: settings.serverHour, days: dailyReport(allCalls()) }),
};

const server = createServer(async (request, response) => {
  const path = request.url!.split('?')[0];
  const send = (status: number, body: unknown) => {
    response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(body));
  };
  if (path === '/mcp') return void mcp(request, response);
  const handler = routes[`${request.method} ${path}`];
  if (!handler) return send(404, { error: 'Такого адреса нет' });
  try {
    send(200, await handler(request));
  } catch (error) {
    console.error(error);
    send(500, { error: 'Внутренняя ошибка' });
  }
});

server.listen(settings.port, () => console.log(`Сервер «Ключа» слушает порт ${settings.port}`));
indexReady().catch((error) => console.error('Индекс не построен:', error.message));
