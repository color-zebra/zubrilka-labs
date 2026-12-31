import { createHmac, timingSafeEqual } from 'node:crypto';

/** Секрет, который знаем только мы и платёжный сервис. В жизни он лежит в хранилище секретов, а не в коде. */
const SECRET = 'uchebnyi-sekret-5101';

/**
 * Правда ли сообщение прислал платёжный сервис. raw — тело, как оно пришло.
 * header — заголовок Pay-Signature: t=1997600400,v1=5addc2d8…
 */
export function isGenuine(raw: Buffer, header = ''): boolean {
  const { t, v1 } = Object.fromEntries(header.split(',').map((part) => part.split('=')));
  const age = Math.abs(Date.now() / 1000 - Number(t));
  if (!(age <= 300)) return false;

  const ours = createHmac('sha256', SECRET).update(`${t}.`).update(raw).digest();
  const theirs = Buffer.from(v1 ?? '', 'hex');
  return ours.length === theirs.length && timingSafeEqual(ours, theirs);
}
