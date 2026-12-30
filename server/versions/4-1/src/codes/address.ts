import type { Request } from 'express';

/** С какого адреса пришёл человек. Перед сервером стоит наш прокси, он дописывает адрес в заголовок. */
export function addressOf(request: Request): string {
  const line = String(request.headers['x-forwarded-for'] ?? request.socket.remoteAddress);
  return line.split(',')[0].trim();
}
