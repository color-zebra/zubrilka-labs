import { createHmac, timingSafeEqual } from 'node:crypto';

export function isGenuine(raw: Buffer, header = ''): boolean {
  const { t, v1 } = Object.fromEntries(header.split(',').map((part) => part.split('=')));
  const age = Math.abs(Date.now() / 1000 - Number(t));
  if (!(age <= 300)) return false;

  const ours = createHmac('sha256', SECRET).update(`${t}.`).update(raw).digest();
  const theirs = Buffer.from(v1 ?? '', 'hex');
  return ours.length === theirs.length && timingSafeEqual(ours, theirs);
}
