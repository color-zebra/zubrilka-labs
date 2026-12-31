import { transaction } from '../db/index.ts';
import type { PaymentEvent } from './event.ts';
import { onEvent } from './on-paid.ts';

/** Пришло настоящее сообщение. Вернулись без ошибки — сервер ответит 200, и сервис его больше не пришлёт. */
export async function accept(event: PaymentEvent) {
  await transaction((tx) => onEvent(tx, event));
}
