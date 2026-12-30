import { current } from './context.ts';

/** Шаг запроса: чего он ждал, когда это началось и сколько длилось. Время — в мс от начала запроса. */
export interface Step {
  name: string;
  from: number;
  ms: number;
}

export interface Trace {
  req: string;
  line: string;
  steps: Step[];
}

/** Последние запросы по шагам: их спрашивают через внутренний порт. */
const KEEP = 3000;
const recent = new Map<string, Trace>();
const round = (ms: number) => Math.round(ms * 10) / 10;

export async function step<T>(name: string, work: () => Promise<T>): Promise<T> {
  const context = current();
  const from = performance.now();
  try {
    return await work();
  } finally {
    context?.steps.push({ name, from: round(from - context.began), ms: round(performance.now() - from) });
  }
}

export function remember(trace: Trace) {
  recent.set(trace.req, trace);
  if (recent.size > KEEP) recent.delete(recent.keys().next().value!);
}

export const findTrace = (req: string) => recent.get(req) ?? null;
