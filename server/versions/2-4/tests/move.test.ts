import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newBooking, newFlat, startServer } from './helpers.ts';

test('перенести бронь на занятые даты нельзя', async () => {
  const server = await startServer();
  const flat = await newFlat();
  await newBooking(flat, '2032-03-01', '2032-03-05');
  const mine = await newBooking(flat, '2032-03-10', '2032-03-12');

  const answer = await server.post(`/bookings/${mine}/move`, {
    checkIn: '2032-03-02', checkOut: '2032-03-04',
  });

  assert.ok(answer.status >= 400);
});
