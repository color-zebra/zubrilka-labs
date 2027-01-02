// Улики дела wrong-refund из сырого вывода. Прогон — refund-today стенда two-sites: 20 ноября 2031 года, с 11:00 до 12:20.
// Часы сервера уже идут по ноябрю 2031 года, поэтому строки журналов взяты как есть. Считаются только таблицы.
const COPIES = ["server-1", "server-2", "server-3", "server-4"];
const PLACES = { page: "страница брони", button: "кнопка «Отменить»", support: "экран поддержки" };
/** Последние двадцать минут записи: за них считаются запросы и приборы. */
const LAST = { from: 3600, to: 4800 };
const MONEY = /^\S+T(\d\d):(\d\d):\S+ (\S+) INFO +\[money\] +req=\S+ (page|button|support) booking=(\d+) by=guest left=1 (?:hour=\d+ )?guest=(\d+)/;

const json = (text) => text.trim().split("\n").map((line) => JSON.parse(line));
const at = (list, share) => list.toSorted((a, b) => a - b)[Math.floor(list.length * share)];
const number = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");
const average = (list) => Math.round(list.reduce((sum, n) => sum + n, 0) / list.length);

/** Что оставить от журналов: всё о бронях с заездом завтра и условиями от 17 ноября. */
export const keep = {
  "requests.jsonl": (line) => JSON.parse(line).t >= LAST.from * 1000,
  ...Object.fromEntries(COPIES.map((copy) => [`${copy}.log`, (line, ids) => (line.match(/\b17\d{5}\b/g) ?? []).some((id) => ids.has(id))])),
};

/** Расчёты об этих бронях по порядку: когда, кто, откуда спросили и удержана ли ночь. */
export function settlements(read) {
  const bookings = new Map(json(read("bookings.jsonl")).filter(({ tenant }) => tenant === 1).map((b) => [String(b.id), b]));
  const lines = COPIES.flatMap((copy) => read(`${copy}.log`).split("\n")).sort();
  const list = lines.flatMap((line) => {
    const [, hour, minute, copy, place, id, guest] = MONEY.exec(line) ?? [];
    const booking = bookings.get(id);
    if (!booking || Number(hour) < 11) return [];
    // В Калининграде на час меньше, чем в Москве.
    const local = Number(hour) - (booking.city === "Калининград" ? 1 : 0);
    return [{ time: `${hour}:${minute}`, copy, place, booking, local, early: local < 12, kept: Number(guest) < booking.price }];
  });
  return { bookings, lines, list };
}

export default ({ read }) => {
  const { lines, list } = settlements(read);
  const early = list.filter((one) => one.early);
  const count = (part) => [part.length, part.filter((one) => !one.kept).length, part.filter((one) => one.kept).length].map(number);
  // Те же расчёты по броням: сколько броней и у скольких из них хотя бы один расчёт удержал ночь.
  const bookings = (part) => [part, part.filter((one) => one.kept)].map((some) => number(new Set(some.map((one) => one.booking)).size));
  const requests = json(read("requests.jsonl")).filter(({ t }) => t >= LAST.from * 1000);
  const numbers = json(read("numbers.jsonl")).filter(({ second }) => second > LAST.from && second <= LAST.to);
  // Брони, в которых до полудня нажимали «Отменить», по номеру.
  const pressed = [...new Set(early.filter((one) => one.place === "button").map((one) => one.booking))].sort((a, b) => a.id - b.id);
  const kaliningrad = (one) => one.booking.city === "Калининград";

  return {
    copies: {
      rows: COPIES.map((copy, i) => {
        const own = requests.filter((r) => r.copy === copy);
        return [copy, number(own.length), String(own.filter((r) => r.status >= 500).length), `${at(own.map((r) => r.ms), 0.99)} мс`,
          `${average(numbers.map((n) => n.copies[i].cpu))} %`];
      }),
    },
    "by-place": { rows: Object.entries(PLACES).map(([place, title]) => [title, ...bookings(early.filter((one) => one.place === place))]) },
    "by-city": {
      rows: [
        ["Калининград", "с 10:00 до 11:20", ...bookings(list.filter(kaliningrad))],
        ["остальные города", "с 11:00 до 12:00", ...bookings(early.filter((one) => !kaliningrad(one)))],
        ["остальные города", "с 12:00 до 12:20", ...bookings(list.filter((one) => !one.early))],
      ],
    },
    "by-copy": { rows: COPIES.map((copy) => [copy, ...count(early.filter((one) => one.copy === copy))]) },
    versions: { lines: json(read("releases.jsonl")).map((one) => `$ curl -s ${one.copy}:3001/release\n${JSON.stringify(one)}`).join("\n") },
    rollout: { lines: `$ tail -6 rollout.log\n${read("rollout.log")}` },
    "booking-log": { lines: lines.filter((line) => line.includes("[money]") && line.includes("booking=1774049")).join("\n") },
    "saved-terms": {
      rows: pressed.map((b) => [String(b.id), `${b.terms.freeUntilHour}:00`, `${b.terms.freeDays} дня`, b.city, `${number(b.price)} ₽`]),
    },
  };
};
