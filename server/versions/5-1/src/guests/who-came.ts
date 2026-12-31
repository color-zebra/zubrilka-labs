import type { Request } from 'express';

/**
 * Кто пришёл. Вход в этой копии не настоящий: она верит заголовку x-guest на слово, а без него считает,
 * что пришла гостья номер 1, Дарья. Как входят по-настоящему — в практикуме «Взломать и починить».
 */
export const whoCame = (request: Request): number => Number(request.headers['x-guest'] ?? 1);
