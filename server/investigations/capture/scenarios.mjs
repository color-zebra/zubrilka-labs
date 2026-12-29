// Что снимаем. Время — секунды от начала записи. Перед записью идёт прогрев, он в вывод не попадает.
// copies   — сколько копий за прокси: четыре или одна вторая (тогда и людей вчетверо меньше);
// agencies — [с какой секунды, сколько агентств партнёра]; каждое раз в минуту обходит свои квартиры по одной;
// heavy    — доля фотографий, которые ещё не сжаты;
// mailed   — люди, пришедшие по письму: [с какой секунды, сколько в секунду]; работают на сайте три минуты;
// jobs     — [секунда, копия, путь]: выплаты и рассылка;
// seed     — с чего начать случайные числа: у разных дней разные посетители;
// shots    — [секунда, что снять]: threads, disk, sessions, traces.
const PEOPLE = 115;
/** Каждая копия раз в две минуты смотрит, нет ли новых выплат; часы у копий разные. Копия 3, которую показываем, первая. */
const payouts = (from) => [[3, 0], [1, 45], [2, 90], [4, 140]].map(([n, after]) => [from + after, `server-${n}`, "/payouts?workers=14"]);

export const SCENARIOS = {
  smoke: {
    copies: "one", rate: PEOPLE / 4, seconds: 40, agencies: [[0, 2], [6, 16]], heavy: 0.015,
    shots: [[8, "traces"], [28, "threads"], [30, "disk"], [32, "sessions"], [38, "traces"]],
  },
  "smoke-pages": {
    copies: "four", rate: PEOPLE, seconds: 180, agencies: [[0, 2]], heavy: 0.012,
    jobs: payouts(20),
    shots: [[150, "sessions"], [160, "traces"]],
  },
  "smoke-cabinet": {
    copies: "four", rate: PEOPLE, seconds: 260, agencies: [[0, 2]], heavy: 0.012, mailed: [[0, 0], [20, 1.5]],
    jobs: [[20, "server-3", "/mailing?first=120000&count=20000"]],
    shots: [[200, "sessions"], [220, "traces"]],
  },
  "photos-yesterday": {
    copies: "one", rate: PEOPLE / 4, seconds: 240, agencies: [[0, 2]], heavy: 0.012,
    shots: [[150, "threads"], [170, "disk"], [190, "states"], [200, "traces"]],
  },
  "photos-today": {
    copies: "one", rate: PEOPLE / 4, seconds: 540, agencies: [[0, 2], [120, 16], [480, 0]], heavy: 0.015,
    shots: [[60, "traces"], [240, "traces"], [300, "threads"], [320, "disk"], [335, "states"], [360, "traces"], [450, "traces"], [530, "traces"]],
  },
  // Обычные дни обоих дел о соединениях: ни выплат, ни рассылки.
  "pages-yesterday": {
    copies: "four", rate: PEOPLE, seconds: 240, agencies: [[0, 2]], heavy: 0.012,
    shots: [[150, "sessions"], [200, "traces"]],
  },
  "cabinet-yesterday": {
    copies: "four", rate: PEOPLE, seconds: 240, agencies: [[0, 2]], heavy: 0.012, seed: 20310826,
    shots: [[150, "sessions"], [200, "traces"]],
  },
  "pages-today": {
    copies: "four", rate: PEOPLE, seconds: 480, agencies: [[0, 2]], heavy: 0.012,
    jobs: [
      ...payouts(120),
      ...[200, 260, 300, 330, 390].map((second, n) => [second, "server-3", `/mailing?first=${300_000 + n * 100}&count=100`]),
    ],
    shots: [[60, "traces"], [240, "traces"], [270, "sessions"], [300, "traces"], [331, "sessions"], [360, "traces"], [392, "sessions"]],
  },
  "cabinet-today": {
    copies: "four", rate: PEOPLE, seconds: 480, agencies: [[0, 2]], heavy: 0.012, mailed: [[0, 0], [120, 2]],
    jobs: [
      [120, "server-3", "/mailing?first=120000&count=30000"],
      [200, "server-1", "/payouts?workers=1"],
      [200, "server-4", "/payouts?workers=1"],
    ],
    shots: [[60, "traces"], [240, "traces"], [270, "sessions"], [300, "traces"], [331, "sessions"], [360, "traces"], [392, "sessions"]],
  },
};
