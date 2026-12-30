import { AsyncLocalStorage } from 'node:async_hooks';

/** Что известно о запросе на всём его пути. */
export interface Context {
  requestId: string;
  /** Кто пришёл: человек, каталог компании или никто. Узнаётся по дороге. */
  who?: string;
}

const box = new AsyncLocalStorage<Context>();
export const runWith = <T>(context: Context, work: () => T) => box.run(context, work);
export const current = () => box.getStore();
