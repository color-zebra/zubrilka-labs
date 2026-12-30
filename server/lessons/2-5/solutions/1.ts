import { AsyncLocalStorage } from 'node:async_hooks';

const context = new AsyncLocalStorage<Context>();

/** Запускает work. Всё, что work вызовет, увидит этот контекст, а соседний запрос — свой. */
export function runWith<T>(next: Context, work: () => T): T {
  return context.run(next, work);
}

export function current(): Context {
  const mine = context.getStore();
  if (!mine) throw new Error('Нет контекста запроса');
  return mine;
}

// tenants/enter.ts
/** Первая остановка любого запроса: чей он. Говорит об этом только имя сайта. */
export async function enter(request: Request, _: Response, next: NextFunction) {
  const tenant = await withoutTenant((tx) =>
    new TenantsTable(tx).byHost(request.hostname));
  if (!tenant) throw new NotFoundException('Такого сайта нет');
  runWith({ tenant }, next);
}
