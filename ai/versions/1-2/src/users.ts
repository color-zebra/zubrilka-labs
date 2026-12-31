// Кто спрашивает. Ключ приходит в заголовке Authorization; на настоящем сайте его выдаёт вход.
import type { IncomingMessage } from 'node:http';

export interface User {
  id: string;
  name: string;
}

/** Человек без ключа: видит только общие правила. */
export const GUEST: User = { id: 'guest', name: 'гость' };

const USERS = new Map<string, User>([
  ['key-lida', { id: 'lida', name: 'Лида Орлова' }],
  ['key-timur', { id: 'timur', name: 'Тимур Саматов' }],
  ['key-nina', { id: 'nina', name: 'Нина Белова' }],
]);

export function userOf(request: IncomingMessage): User {
  const key = request.headers.authorization?.replace('Bearer ', '');
  return USERS.get(key ?? '') ?? GUEST;
}
