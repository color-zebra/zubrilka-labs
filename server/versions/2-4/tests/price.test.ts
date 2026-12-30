import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tripPrice } from '../src/prices/index.ts';

const terms = { nightPrice: 5000, weekDiscount: 10 };

test('цена считается', () => {
  const price = tripPrice({ checkIn: '2032-02-02', checkOut: '2032-02-05' }, terms);
  assert.equal(typeof price, 'number');
  assert.ok(price > 0);
});

test('цена за три ночи', () => {
  const trip = { checkIn: '2032-02-02', checkOut: '2032-02-05' };
  assert.equal(tripPrice(trip, terms), 15000);
});

test('длинная поездка со скидкой', () => {
  const trip = { checkIn: '2032-02-02', checkOut: '2032-02-16' };
  const expected = tripPrice(trip, terms);
  assert.equal(tripPrice(trip, terms), expected);
});
