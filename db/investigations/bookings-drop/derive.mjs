// Улики дела bookings-drop из ответов на запросы: queries/<имя>.sql → raw/<имя>.txt и .json.
import { formatCount, formatDay, formatPercent, formatSeconds, rowsOf } from "../derive.mjs";

const REASONS = [
  ["Броней в базе", "in_base"],
  ["Счётчик увидел", "seen"],
  ["Гость отказался от куки", "refused"],
  ["Скрипт счётчика не загрузился", "blocked"],
  ["Согласился, скрипт загрузился, а записи нет", "other"],
];

export default ({ read }) => {
  const get = (name) => rowsOf(read, name);
  const pick = (name, column) => get(name).map((row) => row[column]);
  const reasons = get("reasons");
  return {
    counter: { series: { "брони в счётчике": pick("counter", "bookings") } },
    base: { series: { "брони в базе": pick("base", "bookings") } },
    devices: {
      rows: get("devices").map((r) => [r.device, ...[r.july_3, r.july_8, r.july_10].map((n) => formatPercent(n)), formatCount(r.bookings_10)]),
    },
    lag: {
      rows: get("lag").map((r) => [formatDay(r.day), formatCount(r.received), formatCount(r.waiting), formatSeconds(r.half), formatSeconds(r.almost_all)]),
    },
    reasons: { rows: REASONS.map(([title, column]) => [title, ...reasons.map((r) => formatCount(r[column]))]) },
    hours: { series: { "увидел счётчик": pick("hours", "percent") } },
    alike: { rows: get("cuts").map((r) => [r.trait, String(r.seen_percent), String(r.lost_percent)]) },
    missing: { lines: read("sample.txt") },
  };
};
