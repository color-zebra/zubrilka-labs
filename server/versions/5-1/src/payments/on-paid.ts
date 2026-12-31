import type { Tx } from '../db/index.ts';
import type { PaymentEvent } from './event.ts';
import { PaymentsTable } from './payments.table.ts';

/** Сервис говорит, что деньги пришли. */
export async function onPaid(tx: Tx, event: PaymentEvent) {
  await new PaymentsTable(tx).markSucceeded(event.order);
}

/** Сервис говорит, что банк отказал. */
export async function onFailed(tx: Tx, event: PaymentEvent) {
  await new PaymentsTable(tx).markFailed(event.order);
}
