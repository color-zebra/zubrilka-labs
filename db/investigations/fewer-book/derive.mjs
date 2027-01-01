// Улики дела fewer-book из ответов на запросы: queries/<имя>.sql → raw/<имя>.txt и .json.
import { formatCount, formatPercent, rowsOf } from "../derive.mjs";

const week = { до: "7–13 октября", после: "16–22 октября" };
const SOURCES = ["поиск", "прямой", "реклама", "соцсети"];
const NAMES = { поиск: "из поисковика", прямой: "сами, по адресу или закладке", реклама: "по рекламе", соцсети: "из соцсетей" };

export default ({ read }) => {
  const get = (name) => rowsOf(read, name);
  const base = get("base");
  const ofWeek = (rows, from, to) => rows.filter((r) => r.day >= from && r.day <= to);
  const [before, after] = [["2030-10-07", "2030-10-13"], ["2030-10-16", "2030-10-22"]].map((edge) => ofWeek(base, ...edge));
  const path = get("path");
  const sources = get("sources");
  const DAYS = ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"];
  const byDay = (rows) => new Map(rows.map((r) => [(new Date(`${r.day}T12:00Z`).getUTCDay() + 6) % 7, r.bookings]));
  const [old, fresh] = [before, after].map(byDay);
  const sum = (rows) => rows.reduce((all, r) => all + r.bookings, 0);
  return {
    daily: { series: { "забронировали": get("daily").map((r) => r.percent) } },
    devices: { rows: ["компьютер", "телефон"].map((device) => [device, ...get("devices").filter((r) => r.device === device).map((r) => formatPercent(r.percent, 1))]) },
    path: {
      rows: [["искали", "searched"], ["открыли квартиру", "viewed"], ["открыли форму", "form"], ["забронировали", "booked"]].map(([title, key]) => [title, ...path.map((r) => formatCount(r[key]))]),
    },
    base: { rows: [...DAYS.map((day, i) => [day, formatCount(old.get(i)), formatCount(fresh.get(i))]), ["вся неделя", formatCount(sum(before)), formatCount(sum(after))]] },
    sources: { rows: SOURCES.map((source) => [NAMES[source], ...sources.filter((r) => r.source === source).map((r) => formatPercent(r.percent, 1))]) },
    many: { rows: get("many").map((r) => [r.opened, formatCount(r.before), formatCount(r.after)]) },
    gaps: { rows: get("gaps").map((r) => [r.pause, formatCount(r.before), formatCount(r.after)]) },
    marked: { rows: get("marked").map((r) => [week[r.week], formatCount(r.robots), formatCount(r.bookings)]) },
    guest: { lines: read("guest.txt") },
    server: { lines: `${read("server.txt").trimEnd()}\n\n${read("ahead.txt").trimEnd()}` },
    shown: { rows: get("shown").map((r) => [week[r.week], ...[r.viewers, r.shown, r.bookers].map(formatCount), formatPercent(r.percent, 1).replace(/\s?%/, "")]) },
  };
};
