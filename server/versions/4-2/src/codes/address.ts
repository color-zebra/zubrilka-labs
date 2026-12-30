import type { Request } from 'express';

/** С какого адреса пришёл человек. Верим только последнему в списке: его дописал наш прокси. */
export function addressOf(request: Request): string {
  const line = String(request.headers['x-forwarded-for'] ?? request.socket.remoteAddress);
  return line.split(',').at(-1)!.trim();
}
