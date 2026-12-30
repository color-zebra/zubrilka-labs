import { AsyncLocalStorage } from 'node:async_hooks';

/** Заказчик: организация, которая работает на нашем сервере под своей вывеской. */
export interface Tenant {
  id: number;
  name: string;
  phone: string;
  /** От кого уходят письма. */
  mailFrom: string;
}

/** Что известно о запросе на всём его пути. */
export interface Context {
  tenant: Tenant;
}

const context = new AsyncLocalStorage<Context>();

/** Запускает work. Всё, что work вызовет, увидит этот контекст, а соседний запрос — свой. */
export function runWith<T>(next: Context, work: () => T): T {
  return context.run(next, work);
}

/** Контекст запроса, который сейчас выполняется. */
export function current(): Context {
  const mine = context.getStore();
  if (!mine) throw new Error('Нет контекста запроса');
  return mine;
}
