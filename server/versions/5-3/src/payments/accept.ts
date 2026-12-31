import { transaction } from '../db/index.ts';
import type { PaymentEvent } from './event.ts';
import { EventsTable } from './events.table.ts';

/** Пришло настоящее сообщение: записываем, и всё. Разберётся исполнитель. */
export async function accept(event: PaymentEvent) {
  await transaction((tx) => new EventsTable(tx).insert(event));
}
