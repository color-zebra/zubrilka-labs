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

let context: Context | undefined;

/** Запоминает контекст и запускает work. */
export function runWith<T>(next: Context, work: () => T): T {
  context = next;
  return work();
}

/** Контекст запроса, который сейчас выполняется. */
export function current(): Context {
  if (!context) throw new Error('Нет контекста запроса');
  return context;
}
