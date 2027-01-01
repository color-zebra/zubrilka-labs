import { transaction } from '../db/index.ts';
import { EventsTable } from './events.table.ts';
import { onEvent } from './on-paid.ts';

/** Дело исполнителя: разобрать одно записанное сообщение. false — разбирать нечего. */
export async function handleNext(): Promise<boolean> {
  return transaction(async (tx) => {
    const events = new EventsTable(tx);
    const event = await events.next();
    if (!event) return false;
    await onEvent(tx, event);
    await events.markDone(event.id);
    return true;
  });
}
