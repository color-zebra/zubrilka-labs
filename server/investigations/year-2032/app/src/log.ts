import { hostname } from 'node:os';
import { stamp } from './clock.ts';
import { current } from './context.ts';

/** Журнал: время, копия, важность, часть сервера, номер запроса, что случилось. Номер кладёт контекст запроса. */
export function log(level: 'INFO' | 'WARN' | 'ERROR', part: string, text: string) {
  const request = current()?.requestId;
  process.stdout.write(`${stamp()} ${hostname()} ${level.padEnd(5)} ${`[${part}]`.padEnd(8)} ${request ? `req=${request} ` : ''}${text}\n`);
}
