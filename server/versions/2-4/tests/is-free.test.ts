import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BookingsTable } from '../src/bookings/bookings.table.ts';

const fakeTx = (rows: object[]) => ({ query: async () => ({ rows }) }) as any;
const trip = { checkIn: '2032-02-02', checkOut: '2032-02-05' };

test('квартира свободна, если броней нет', async () => {
  assert.equal(await new BookingsTable(fakeTx([])).isFree(7, trip), true);
});

test('квартира занята, если бронь есть', async () => {
  assert.equal(await new BookingsTable(fakeTx([{ id: 1 }])).isFree(7, trip), false);
});
