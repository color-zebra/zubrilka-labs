// Что снимаем. from — который час «у Ключа», когда началась запись; перед ней идёт прогрев.
//   seconds — сколько пишем; rate — запросов в секунду на оба сайта; seed — с чего начать случайные числа;
//   held    — копия, которую выкатка пропускает;
//   leaving — раз во сколько секунд кто-то открывает бронь с заездом завтра.
export const SCENARIOS = {
  smoke: { from: "2031-11-20T11:50:00+03:00", seconds: 40, rate: 115, seed: 1, held: "server-4", leaving: 1 },
  "refund-today": { from: "2031-11-20T11:00:00+03:00", seconds: 4800, rate: 115, seed: 20311120, held: "server-4", leaving: 28 },
  "refund-normal": { from: "2031-11-20T11:00:00+03:00", seconds: 2400, rate: 115, seed: 20311119, leaving: 28 },
};
