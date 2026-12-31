// Что снимаем. from — который час «у Ключа», когда началась запись; seconds — сколько пишем; seed — с чего начать случайные числа;
// release — номер выпуска на копиях; run — чей день разыгрываем: days/<run>.mjs.
export const SCENARIOS = {
  "bank-smoke": { from: "2032-04-29T11:30:00+03:00", seconds: 60, seed: 1, release: 2478, run: "bank", quick: true },
  bank: { from: "2032-04-29T11:20:00+03:00", seconds: 4860, seed: 20320429, release: 2478, run: "bank" },
  "hall-smoke": { from: "2032-08-05T09:00:00+03:00", seconds: 60, seed: 1, release: 2702, run: "hall", quick: true },
  hall: { from: "2032-08-05T09:00:00+03:00", seconds: 7800, seed: 20320815, release: 2702, run: "hall" },
};
