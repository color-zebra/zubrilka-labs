// tests/price.test.ts — файл целиком
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tripPrice } from '../src/prices/index.ts';

const klyuch = { nightPrice: 5000, weekDiscount: 10 };
const price = (checkIn: string, checkOut: string, terms = klyuch) =>
  tripPrice({ checkIn, checkOut }, terms);

// 2 февраля 2032 года — понедельник.
test('будни — просто сумма ночей', () => {
  assert.equal(price('2032-02-02', '2032-02-06'), 20000);
});

test('ночь с субботы дороже на десятую часть', () => {
  assert.equal(price('2032-02-07', '2032-02-08'), 5500);
});

test('ночь с воскресенья — тоже', () => {
  assert.equal(price('2032-02-08', '2032-02-09'), 5500);
});

test('ночь с пятницы — обычная', () => {
  assert.equal(price('2032-02-06', '2032-02-07'), 5000);
});

test('цена каждой ночи округляется до рубля', () => {
  // 4324 × 1,1 = 4756,4 → 4756, и так две ночи.
  const terms = { nightPrice: 4324, weekDiscount: 10 };
  assert.equal(price('2032-02-07', '2032-02-09', terms), 9512);
});

test('шесть ночей — ещё без скидки', () => {
  assert.equal(price('2032-02-02', '2032-02-08'), 30500);
});

test('семь ночей — уже со скидкой', () => {
  // 5 × 5000 + 2 × 5500 = 36 000, минус 10 %.
  assert.equal(price('2032-02-02', '2032-02-09'), 32400);
});

test('скидку назначает заказчик', () => {
  const terms = { nightPrice: 5000, weekDiscount: 15 };
  assert.equal(price('2032-02-02', '2032-02-09', terms), 30600);
});
