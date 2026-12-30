import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BookingsTable } from '../src/bookings/bookings.table.ts';
import { inKlyuch, newBooking, newFlat } from './helpers.ts';

const isFree = (flat: number, checkIn: string, checkOut: string, except?: number) =>
  inKlyuch((tx) =>
    new BookingsTable(tx, 1).isFree(flat, { checkIn, checkOut }, except));

/** Квартира, занятая с 10 по 15 марта. */
async function busyFlat(status?: 'waiting' | 'cancelled') {
  const flat = await newFlat();
  const booking = await newBooking(flat, '2032-03-10', '2032-03-15', status);
  return { flat, booking };
}

test('даты внутри чужой брони заняты', async () => {
  const { flat } = await busyFlat();
  assert.equal(await isFree(flat, '2032-03-11', '2032-03-13'), false);
});

test('даты вокруг чужой брони заняты', async () => {
  const { flat } = await busyFlat();
  assert.equal(await isFree(flat, '2032-03-08', '2032-03-20'), false);
});

test('заехать в день чужого выезда можно', async () => {
  const { flat } = await busyFlat();
  assert.equal(await isFree(flat, '2032-03-15', '2032-03-18'), true);
});

test('выехать в день чужого заезда можно', async () => {
  const { flat } = await busyFlat();
  assert.equal(await isFree(flat, '2032-03-08', '2032-03-10'), true);
});

test('отменённая бронь дат не занимает', async () => {
  const { flat } = await busyFlat('cancelled');
  assert.equal(await isFree(flat, '2032-03-11', '2032-03-13'), true);
});

test('неоплаченная бронь даты занимает', async () => {
  const { flat } = await busyFlat('waiting');
  assert.equal(await isFree(flat, '2032-03-11', '2032-03-13'), false);
});

test('бронь в соседней квартире не мешает', async () => {
  await busyFlat();
  const flat = await newFlat();
  assert.equal(await isFree(flat, '2032-03-11', '2032-03-13'), true);
});

test('бронь, которую переносят, сама себе не мешает', async () => {
  const { flat, booking } = await busyFlat();
  assert.equal(await isFree(flat, '2032-03-12', '2032-03-17', booking), true);
});
