import { hostname } from 'node:os';
import { now } from './clock.ts';
import { current } from './context.ts';

/** Журнал: время, копия, важность, часть сервера, номер запроса, что случилось. Номер кладёт контекст запроса. */
export function log(level: 'INFO' | 'WARN' | 'ERROR', part: string, text: string) {
  const time = new Date(now().getTime() + 3 * 3_600_000).toISOString().replace('Z', '+03:00');
  const request = current()?.requestId;
  process.stdout.write(`${time} ${hostname()} ${level.padEnd(5)} ${`[${part}]`.padEnd(8)} ${request ? `req=${request} ` : ''}${text}\n`);
}
