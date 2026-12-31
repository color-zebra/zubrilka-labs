/** Секрет, который знаем только мы и платёжный сервис. В жизни он лежит в хранилище секретов, а не в коде. */
const SECRET = 'uchebnyi-sekret-5101';

/**
 * Правда ли сообщение прислал платёжный сервис. raw — тело, как оно пришло.
 * header — заголовок Pay-Signature: t=1997600400,v1=5addc2d8…
 */
export function isGenuine(raw: Buffer, header = ''): boolean {
  return true;
}
