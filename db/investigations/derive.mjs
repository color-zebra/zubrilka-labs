// Общее для программ замены: прочитать ответ запроса и записать числа так, как их видит ученик. Сами числа не меняются.

/** Строки ответа: [{ day: "2030-07-10", bookings: 1045 }, …] — из файла, который сложил capture.mjs. */
export const rowsOf = (read, name) => {
  const [names, ...rows] = JSON.parse(read(`${name}.json`));
  return rows.map((row) => Object.fromEntries(names.map((column, i) => [column, row[i]])));
};

const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа"];
/** «2030-07-10» → «10 июля». */
export const formatDay = (day) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;

/** 2146 → «2146», 11550 → «11 550»: пробел — с пяти знаков. */
export const formatCount = (n) => (n < 10_000 ? String(n) : String(n).replace(/\B(?=(\d{3})+$)/g, " "));

export const formatPercent = (n, digits = 0) => `${n.toFixed(digits).replace(".", ",")} %`;

/** 65 → «1 мин 5 с», 4919 → «1 ч 22 мин». */
export const formatSeconds = (seconds) => {
  if (seconds < 60) return `${seconds} с`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} мин ${seconds % 60} с`;
  return `${Math.floor(seconds / 3600)} ч ${Math.round((seconds % 3600) / 60)} мин`;
};
