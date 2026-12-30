// Улики дела form-won из ответов на запросы: queries/<имя>.sql → raw/<имя>.txt и .json.
import { formatCount, formatPercent, formatSeconds, rowsOf } from "../derive.mjs";

const FORMS = { old: "прежняя, три шага", new: "новая, один экран" };
const TRAITS = [
  ["людей", (r) => formatCount(r.people)],
  ["забронировали", (r) => formatPercent(r.booked_percent)],
  ["вошли, данные уже сохранены", (r) => formatPercent(r.logged_in_percent)],
  ["телефон старше пяти лет", (r) => formatPercent(r.old_phone_percent)],
  ["браузер есть в справочнике", (r) => formatPercent(r.in_catalog_percent)],
  ["от формы до брони, половина уложилась за", (r) => formatSeconds(r.half_seconds)],
];
const number = (n, digits = 1) => n.toFixed(digits).replace(".", ",");

/** Разница долей и её интервал: две стандартные ошибки в каждую сторону, как в курсе. */
function compare(before, after) {
  const [a, b] = [before, after].map((r) => r.bookings / r.people);
  const error = Math.sqrt((a * (1 - a)) / before.people + (b * (1 - b)) / after.people);
  const [diff, low, high] = [b - a, b - a - 2 * error, b - a + 2 * error].map((x) => number(100 * x));
  return `+${diff} пункта, от ${low} до ${high}`;
}

export default ({ read }) => {
  const get = (name) => rowsOf(read, name);
  const report = get("report");
  const daily = get("daily");
  const lost = get("lost");
  const both = Object.fromEntries(get("both").map((r) => [r.groups, formatCount(r.browsers)]));
  return {
    report: {
      rows: [
        ...report.map((r) => [FORMS[r.variant], formatCount(r.people), formatCount(r.bookings), formatPercent(r.percent, 1)]),
        ["разница", "—", "—", compare(...report)],
      ],
    },
    daily: { series: { "прежняя форма": daily.map((r) => r.old), "новая форма": daily.map((r) => r.new) } },
    phones: { rows: get("phones").map((r) => [r.phone, formatPercent(r.old_percent, 1), formatPercent(r.new_percent, 1)]) },
    "seen-forms": { rows: [["только прежнюю", both.old], ["только новую", both.new], ["обе", both["new + old"]]] },
    funnel: {
      rows: get("funnel").map((r) => [FORMS[r.variant], ...[r.opened, r.shown_count, r.in_report].map(formatCount)]),
    },
    lost: { rows: TRAITS.map(([title, format]) => [title, ...lost.map(format)]) },
    person: { lines: read("one.txt") },
    query: { lines: read("report.txt") },
    marked: {
      rows: get("marked").map((r) => [FORMS[r.variant], ...[r.marked, r.named_robot, r.booked].map(formatCount)]),
    },
  };
};
