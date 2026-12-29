// Общее для программ замены: из сырого вывода — то, что стоит в уликах. Программа вправе сдвинуть время целиком, заменить
// id и адреса контейнеров, посчитать таблицу или график. Растягивать время и переписывать строки нельзя.
const HOUR = 3_600_000;
/** Время в уликах — московское, а снимали по часам машины. */
const show = (ms) => new Date(ms + 3 * HOUR).toISOString();

/**
 * start — начало записи по часам машины; date — когда этот прогон случился у «Ключа»: '2031-08-19T10:31:00';
 * asked — от какого дня записывалка отсчитывала даты заезда. Они едут вместе с днём прогона, иначе цену спросят на прошлую неделю.
 */
export function makeClock(start, date, asked = date) {
  const DAY = 24 * HOUR;
  const days = Math.round((Date.parse(date.slice(0, 10)) - Date.parse(asked.slice(0, 10))) / DAY);
  /** Даты заезда и отъезда в адресе: from=2031-08-21&to=2031-08-23. */
  const moveDates = (text) =>
    text.replace(/\b(from|to)=(\d{4}-\d\d-\d\d)/g, (_, name, day) => `${name}=${new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10)}`);
  const shift = Date.parse(`${date}+03:00`) - Number(start);
  const shiftLine = (line) =>
    line
      // Журнал сервера и соседей: 2026-12-29T20:58:33.061+03:00
      .replace(/^(\d{4}-\d\d-\d\dT[\d:.]+\+03:00)/, (time) => show(Date.parse(time) + shift).replace("Z", "+03:00"))
      // Прокси пишет без долей секунды и по Гринвичу.
      .replace(/^(\d{4}-\d\d-\d\dT[\d:]+)\+00:00/, (_, time) => `${show(Date.parse(`${time}Z`) + shift).slice(0, 19)}+03:00`);
  return {
    log: (text) => moveDates(text.trimEnd().split("\n").map(shiftLine).join("\n")),
    moveDates,
    /** Секунда записи → «10:36:20». */
    time: (second) => show(Number(start) + shift + second * 1000).slice(11, 19),
  };
}

export const readLines = (text) => text.trim().split("\n").map((line) => JSON.parse(line));

export function percentile(values, share) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
}

/** «1 428», «2,32 с», «7 мс» — как в таблицах дела. */
export const number = (value) => String(Math.round(value)).replace(/\B(?=(\d{3})+$)/g, " ");
/** Вид адреса, как в метриках: без параметров после «?». */
export const nameKind = (kind) => (kind === "other" ? "прочее: иконка сайта, роботы" : kind.replace(/\?.*/, ""));
/** Строки таблицы по убыванию запросов; число запросов — во втором столбце. */
export const byRequests = (rows) => [...rows].sort((a, b) => Number(b[1].replaceAll(" ", "")) - Number(a[1].replaceAll(" ", "")));
export const duration = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(2).replace(".", ",")} с` : `${Math.round(ms)} мс`);

/** Значение на каждом отрезке по step секунд: [с какой секунды, по какую). */
export const byStep = (list, from, to, step, count) =>
  Array.from({ length: Math.round((to - from) / step) }, (_, i) =>
    count(list.filter(({ t }) => t >= (from + i * step) * 1000 && t < (from + (i + 1) * step) * 1000)),
  );

/** Запрос по шагам — как печатает его трасса: когда начался шаг, сколько длился и чем кончился. */
export function printTrace({ req, method, path, status, ms, error, steps }) {
  const line = (from, took, name) => `${from.padStart(8)} ${took.padStart(8)}  ${name}`;
  const time = (value) => `${value.toFixed(1)}ms`;
  return [
    `req=${req} ${method} ${path} ${status} ${Math.round(ms)}ms${error ? ` ${error}` : ""}`,
    line("start", "duration", "step"),
    ...steps.map((s) => line(time(s.from), time(s.ms), `${s.name}${s.error ? `  ERROR ${s.error}` : ""}`)),
  ].join("\n");
}
