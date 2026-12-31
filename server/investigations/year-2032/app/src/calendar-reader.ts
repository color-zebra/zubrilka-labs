import dns from 'node:dns';
import { createServer } from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { log } from './log.ts';

// Отдельная маленькая программа: ходит по чужим ссылкам. Дороги внутрь у неё нет, «Ключ» сам приходит к ней со ссылкой и забирает файл.
const internal = new BlockList();
for (const [net, bits] of [['10.0.0.0', 8], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['0.0.0.0', 8]] as const) internal.addSubnet(net, bits);

/** Проверяем тот самый адрес, к которому сейчас подключимся. */
const safeLookup: LookupFunction = (host, options, done) =>
  dns.lookup(host, { ...options, family: 4 }, (error, found, family) => {
    const all = Array.isArray(found) ? found.map((one) => one.address) : [found];
    if (!error && all.some((address) => internal.check(address))) error = new Error('internal address');
    (done as (...args: unknown[]) => void)(error, found, family);
  });

const LIMIT = 5 * 1024 * 1024;
const get = (url: URL) =>
  new Promise<{ status: number; location?: string; body: string }>((resolve, reject) => {
    const request = https.get(url, { lookup: safeLookup, signal: AbortSignal.timeout(10_000) }, (response) => {
      let body = '';
      response.setEncoding('utf8').on('data', (part) => {
        body += part;
        if (body.length > LIMIT) request.destroy(new Error('too big'));
      });
      response.on('end', () => resolve({ status: response.statusCode!, location: response.headers.location, body })).on('error', reject);
    });
    request.on('error', reject);
  });

/** Переадресаций не больше трёх, каждый новый адрес проходит те же проверки. */
async function read(link: string) {
  let url = new URL(link);
  for (let step = 0; step <= 3; step++) {
    if (url.protocol !== 'https:') throw new Error(`moved to ${url}, refused: not https`);
    if (isIP(url.hostname)) throw new Error(`moved to ${url}, refused: no name`);
    const answer = await get(url);
    if (answer.status >= 300 && answer.status < 400 && answer.location) url = new URL(answer.location, url);
    else if (answer.status !== 200) throw new Error(`answered ${answer.status}`);
    else return { text: answer.body, from: url };
  }
  throw new Error('too many moves');
}

createServer(async (req, res) => {
  const link = decodeURIComponent(req.url!.slice('/?url='.length));
  try {
    const { text, from } = await read(link);
    log('INFO', 'fetch', `${link} 200, ${Buffer.byteLength(text)} bytes${String(from) === link ? '' : ` from ${from}`}`);
    res.end(text);
  } catch (error) {
    log('WARN', 'fetch', `${link} ${(error as Error).name === 'AbortError' || (error as Error).name === 'TimeoutError' ? 'no answer in 10 s' : (error as Error).message}`);
    res.writeHead(502).end();
  }
}).listen(3000, () => log('INFO', 'main', 'ready'));
