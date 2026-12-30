// Что снимаем. from — который час «у Ключа», когда началась запись; перед ней идёт прогрев.
//   seconds — сколько пишем; rate — запросов в секунду на оба сайта; seed — с чего начать случайные числа;
//   held    — копия, которую выкатка пропускает;
//   leaving — раз во сколько секунд кто-то открывает бронь с заездом завтра;
//   release — какой выпуск выкатить; shared — у «Гавани» номера от 1 до 600, а не с 30 001-го;
//   sweep   — на какой секунде программа обходит все страницы «Гавани»; probe — с какой секунды спрашивать у каждой копии одни и те же страницы.
export const SCENARIOS = {
  smoke: { from: "2031-11-20T11:50:00+03:00", seconds: 40, rate: 115, seed: 1, held: "server-4", leaving: 1 },
  "refund-today": { from: "2031-11-20T11:00:00+03:00", seconds: 4800, rate: 115, seed: 20311120, held: "server-4", leaving: 28 },
  "flat-smoke": { from: "2031-12-17T15:05:00+03:00", seconds: 90, rate: 12, seed: 1, release: 2176, shared: true, sweep: { at: 5 }, probe: { at: 5, flats: [145, 94] } },
  "flat-day": { from: "2031-12-17T15:05:00+03:00", seconds: 4500, rate: 12, seed: 20311217, release: 2176, shared: true, sweep: { at: 1800 }, probe: { at: 1500, flats: [145, 94] } },
  "flat-night": { from: "2031-12-17T02:50:00+03:00", seconds: 1900, rate: 0.4, seed: 20311218, release: 2176, shared: true, sweep: { at: 1200 } },
  "flat-before": { from: "2031-12-16T02:50:00+03:00", seconds: 1900, rate: 0.4, seed: 20311216, release: 2171, sweep: { at: 1200 } },
  "refund-normal": { from: "2031-11-20T11:00:00+03:00", seconds: 2400, rate: 115, seed: 20311119, leaving: 28 },
};
