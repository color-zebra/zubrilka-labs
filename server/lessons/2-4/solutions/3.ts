// tests/move.test.ts — файл целиком
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newBooking, newFlat, saved, startServer } from './helpers.ts';

test('перенос на занятые даты: отказ, и ничего не изменилось', async () => {
  const server = await startServer();
  const flat = await newFlat();
  await newBooking(flat, '2032-03-01', '2032-03-05');
  const mine = await newBooking(flat, '2032-03-10', '2032-03-12');
  const before = await saved(mine);

  const answer = await server.post(`/bookings/${mine}/move`, {
    checkIn: '2032-03-02', checkOut: '2032-03-04',
  });

  assert.equal(answer.status, 409);
  // На код смотрит страница, а текст могут переписать хоть завтра.
  assert.equal(answer.body.code, 'dates_taken');
  // Даты, цена, деньги и письма — как были.
  assert.deepEqual(await saved(mine), before);
});
