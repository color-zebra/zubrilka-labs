import { EventsTable } from './events.table.ts';

/** Пришло настоящее сообщение: записываем, и всё. Разберётся исполнитель. */
export async function accept(event: PaymentEvent) {
  await transaction((tx) => new EventsTable(tx).insert(event));
}

// payments/handle-next.ts
import { transaction } from '../db/index.ts';

import { EventsTable } from './events.table.ts';

import { onEvent } from './on-paid.ts';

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

// payments/on-paid.ts
import { JobsTable } from '../jobs/index.ts';

/** Бронь оплачена: подтверждаем, а письмо записываем на потом. */
async function confirm(tx: Tx, bookingId: number) {
  await new BookingsTable(tx).confirm(bookingId);
  await new JobsTable(tx).add('letter', { bookingId });
}
