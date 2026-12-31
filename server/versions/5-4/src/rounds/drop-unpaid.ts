import { BookingsTable } from '../bookings/index.ts';
import { transaction } from '../db/index.ts';
import { PaymentsTable } from '../payments/index.ts';
import { HOLD } from '../times.ts';
import { askAbout } from './ask-waiting.ts';

/** Круг исполнителя: бронь, за которую не заплатили за час, снимаем. */
export async function dropUnpaid() {
  const old = await transaction((tx) => new BookingsTable(tx).findUnpaid(HOLD));
  for (const { id } of old) {
    await askAndDrop(id).catch((error) => console.warn(`Бронь ${id} пока не снимаем: ${error.message}`));
  }
}

/** Сначала спросить о платеже. Сервис промолчал — будет ошибка, и бронь доживёт до следующего круга. */
async function askAndDrop(bookingId: number) {
  const payment = await transaction((tx) => new PaymentsTable(tx).findWaiting(bookingId));
  if (payment) await askAbout(payment.id);
  await transaction((tx) => new BookingsTable(tx).cancel(bookingId));
}
