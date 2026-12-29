import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';

/** Шаг запроса: чего он ждал и сколько. */
interface Step {
  name: string;
  /** Через сколько после начала запроса шаг начался, мс. */
  from: number;
  ms: number;
  error?: string;
}

export interface Trace {
  req: string;
  method: string;
  path: string;
  at: number;
  ms: number;
  status: number;
  error?: string;
  steps: Step[];
}

/** Сколько последних запросов помнить по шагам. */
const KEEP = 1500;
export const recent: Trace[] = [];
export const current = new AsyncLocalStorage<{ trace: Trace; began: number }>();

const round = (ms: number) => Math.round(ms * 10) / 10;

export function startTrace(method: string, path: string) {
  const trace: Trace = { req: randomBytes(3).toString('hex').slice(1), method, path, at: Date.now(), ms: 0, status: 0, steps: [] };
  return { trace, began: performance.now() };
}

export function finishTrace({ trace, began }: { trace: Trace; began: number }, status: number, error?: string) {
  Object.assign(trace, { ms: round(performance.now() - began), status, error });
  recent.push(trace);
  if (recent.length > KEEP) recent.shift();
}

/** Начать шаг; вернётся функция, которая его закончит. */
export function begin(name: string) {
  const store = current.getStore();
  const from = performance.now();
  return (error?: Error) => {
    if (!store) return;
    const ms = round(performance.now() - from);
    store.trace.steps.push({ name, from: round(from - store.began), ms, ...(error ? { error: error.message } : {}) });
  };
}

/** Шаг целиком: сколько ждали обещание и чем оно кончилось. */
export async function step<T>(name: string, work: () => Promise<T>) {
  const end = begin(name);
  try {
    const result = await work();
    end();
    return result;
  } catch (error) {
    end(error as Error);
    throw error;
  }
}
