import { AsyncLocalStorage } from 'node:async_hooks';
import type { Step } from './trace.ts';

export interface Tenant {
  id: number;
  host: string;
}

/** Что известно о запросе на всём его пути. */
export interface Context {
  tenant: Tenant;
  requestId: string;
  /** Когда запрос пришёл, по performance.now(), и что он успел сделать. */
  began: number;
  steps: Step[];
}

const box = new AsyncLocalStorage<Context>();
export const runWith = <T>(context: Context, work: () => T) => box.run(context, work);
export const current = () => box.getStore();

export function currentTenant() {
  const context = current();
  if (!context) throw new Error('Нет контекста запроса');
  return context.tenant.id;
}
