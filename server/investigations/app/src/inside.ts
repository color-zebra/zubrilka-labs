import { createServer } from 'node:http';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { pool } from './database.ts';
import { runMailing, stopMailing } from './mailing.ts';
import { runPayouts, stopPayouts } from './payouts.ts';
import { recent } from './trace.ts';

const delay = monitorEventLoopDelay({ resolution: 10 });
let cpu = process.cpuUsage();
let at = performance.now();

/** Числа с прошлого вопроса: процессор в процентах одного ядра, задержка цикла, соединения. */
function metrics() {
  const used = process.cpuUsage(cpu);
  const now = performance.now();
  const result = {
    cpu: Math.round((used.user + used.system) / 10 / (now - at)),
    // Прибор меряет промежутки между своими отсчётами, поэтому без своих 10 мс.
    loopP50: Math.max(0, delay.percentile(50) / 1e6 - 10),
    loopP99: Math.max(0, delay.percentile(99) / 1e6 - 10),
    busy: pool.busy,
    waiting: pool.waitingCount,
    rssMb: Math.round(process.memoryUsage().rss / 1e6),
  };
  cpu = process.cpuUsage();
  at = now;
  delay.reset();
  return result;
}

const ACTIONS: Record<string, (query: URLSearchParams) => unknown> = {
  '/metrics': metrics,
  '/traces': () => recent,
  '/payouts': (query) => void runPayouts(Number(query.get('workers'))),
  '/payouts/stop': stopPayouts,
  '/mailing': (query) => void runMailing(Number(query.get('first')), Number(query.get('count'))),
  '/mailing/stop': stopMailing,
};

/** Второй порт — для записывалки: в журнал запросов людей она не попадает. */
export function listenInside() {
  delay.enable();
  createServer((request, response) => {
    const url = new URL(request.url!, 'http://inside');
    const action = ACTIONS[url.pathname];
    response.writeHead(action ? 200 : 404).end(JSON.stringify(action?.(url.searchParams) ?? null));
  }).listen(3001);
}
