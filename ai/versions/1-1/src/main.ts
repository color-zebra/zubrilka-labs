// Сервер «Ключа»: адреса и ответы. Сами функции — в соседних файлах.
import { createServer, type IncomingMessage } from 'node:http';
import { answer } from './assistant.ts';
import { parseListing } from './listing.ts';
import { settings } from './settings.ts';

async function readBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

type Handler = (request: IncomingMessage) => Promise<unknown>;

const routes: Record<string, Handler> = {
  'GET /health': async () => ({ ok: true }),
  'POST /ask': async (request) => answer((await readBody(request)).question),
  'POST /listings/parse': async (request) => parseListing((await readBody(request)).text),
};

const server = createServer(async (request, response) => {
  const path = request.url!.split('?')[0];
  const send = (status: number, body: unknown) => {
    response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(body));
  };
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
