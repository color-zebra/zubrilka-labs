import { isDeepStrictEqual } from 'node:util';

import { RuleError } from '../errors.ts';

import { KeysTable } from './keys.table.ts';

/** key — ключ повторного запроса, его присылает сайт. */
async run(bookingId: number, order: Order, key: string) {
  const trips = await this.bookings.trips([bookingId]);
  if (!trips.has(bookingId)) throw new NotFoundException('Такой брони нет');
  return transaction(async (tx) => {
    const keys = new KeysTable(tx, current().tenant.id);
    const request = { bookingId, ...order };
    // Сначала ключ, потом заказ. Второй такой же запрос подождёт здесь, пока закончится первый.
    if (!(await keys.take(key, request))) {
      const first = (await keys.find(key))!;
      if (!isDeepStrictEqual(first.request, request)) {
        throw new RuleError('key_reused', 'С этим ключом уже заказали другое');
      }
      return first.answer;
    }
    const price = PRICES[order.kind];
    const extras = new ExtrasTable(tx, current().tenant.id);
    const id = await extras.insert(bookingId, order, price);
    const answer = { id, ...order, price };
    await keys.saveAnswer(key, answer);
    return answer;
  });
}
