// Улики дела flat-again из сырого вывода. Прогоны стенда two-sites: before — 25 февраля 2032 года с 11:00, night — 26-е с 03:09,
// day — 26-е с 14:55 до 15:40. Часы сервера уже идут по февралю 2032 года. У базы часы настоящие, поэтому время в её журнале
// сдвигаем на разницу из clock.txt, ту же, что у сервера.
const COPIES = ["server-1", "server-2", "server-3", "server-4"];
const FLAT = 312;

const json = (text) => text.trim().split("\n").map((line) => JSON.parse(line));
const number = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");
const MOSCOW = 3 * 3_600_000;
const START = Date.parse("2032-02-26T14:55:00Z");
/** Опрос идёт ровно раз в секунду: в журнале видно 15:20:00.001, в таблице — 15:20:00. */
const clock = (ms) => new Date(Math.round((START + ms) / 1000) * 1000).toISOString().slice(11, 19);
const stamp = (line) => Date.parse(`${line.slice(0, 23)}Z`);

const isPage = (r) => r.kind === "GET /flats/:number";
const QUARTER = 900_000;

/** Что оставить от больших файлов. */
export const keep = {
  "before/requests.jsonl": (line) => line.includes('"sweep":true') || (line.includes('"GET /flats/:number"') && line.includes('"tenant":1')),
  "night/requests.jsonl": (line) => line.includes('"sweep":true'),
  "day/requests.jsonl": (line) => line.includes('"sweep":true') || (line.includes('"GET /flats/:number"') && line.includes('"tenant":1')),
  "day/postgres.log": (line) => line.includes(" server-1 "),
  "day/traces.jsonl": (line) => JSON.parse(line).flat === FLAT,
};

const print = ({ req, line, steps }) =>
  [`$ trace show ${req}`, `req=${req} ${line}`, "   start duration  step", ...steps.map(({ name, from, ms }) => `${`${from.toFixed(1)}ms`.padStart(8)} ${`${ms.toFixed(1)}ms`.padStart(8)}  ${name}`)].join("\n");

/** Чужая страница, вокруг которой собраны улики: первая, что пришлась на время, когда в базе включён журнал запросов. */
export function pick(read) {
  const asked = json(read("day/probe.jsonl"));
  const shift = Number(read("day/clock.txt"));
  const base = read("day/postgres.log").split("\n").filter(Boolean);
  const own = read("day/server-1.log").split("\n");
  for (const at of asked.keys()) {
    const one = asked[at];
    if (!one.foreign) continue;
    const line = own.findIndex((text) => text.includes(`req=${one.req} `));
    const when = stamp(own[line]);
    const query = base.findIndex((text) => text.includes(" server-1 ") && new RegExp(`'\\{(\\d+,)*${FLAT}(,\\d+)*\\}'`).test(text) && Math.abs(Date.parse(`${text.slice(0, 23).replace(" ", "T")}Z`) + shift + MOSCOW - when) < 50);
    if (query >= 0) return { asked, at, own, line, base, query, shift };
  }
  throw new Error("Во время журнала базы чужих страниц не было");
}

export default ({ read }) => {
  const runs = Object.fromEntries(["before", "night", "day"].map((run) => [run, json(read(`${run}/requests.jsonl`))]));
  const swept = (run) => runs[run].filter((r) => r.sweep && isPage(r));
  const count = (requests) => [requests.length, requests.filter((r) => r.foreign).length].map(number);
  const { asked, at, own, line, base, query, shift } = pick(read);
  const traces = new Map(json(read("day/traces.jsonl")).map((one) => [one.req, one]));
  const answer = (one) => `${one.city}, ${one.title}`;
  const page = (one) => `# ${clock(one.t)}, server-1: ${answer(one)}\n${print(traces.get(one.req))}`;

  // Весь ответ базы одному соединению: от BEGIN перед запросом до COMMIT после него.
  const pid = /\[\d+\]/.exec(base[query])[0];
  const talk = base.map((text, i) => [text, i]).filter(([text]) => text.includes(` server-1 ${pid} `));
  const place = talk.findIndex(([, i]) => i === query);
  const from = talk.slice(0, place).findLastIndex(([text]) => text.endsWith("BEGIN"));
  const to = place + talk.slice(place).findIndex(([text]) => text.endsWith("COMMIT"));
  const moved = (text) => `${new Date(Date.parse(`${text.slice(0, 23).replace(" ", "T")}Z`) + shift + MOSCOW).toISOString().replace("T", " ").replace("Z", "")} MSK${text.slice(27)}`;

  // «Квартиры нет»: сколько раз так ответили гостям «Ключа» и сколько из этих квартир на месте.
  const rows = [["25 февраля, 11:00", runs.before, 0], ["26 февраля, 14:55", runs.day, 0], ["26 февраля, 15:10", runs.day, 1], ["26 февраля, 15:25", runs.day, 2]];
  const kinds = { "GET /flats/:number": "страница апартаментов", "GET /flats/:number/quote": "цена на выбранные даты", "GET /flats": "поиск по городу", "GET /bookings/:id": "страница брони" };
  return {
    hours: {
      rows: [["25 февраля, 11:02", ...count(swept("before"))], ["26 февраля, 03:10", ...count(swept("night"))], ["26 февраля, 15:00", ...count(swept("day"))]],
    },
    "by-copy": { rows: COPIES.map((copy) => [copy, ...["day", "night"].flatMap((run) => count(swept(run).filter((r) => r.copy === copy)))]) },
    "by-page": { rows: Object.entries(kinds).map(([kind, title]) => [title, ...count(runs.day.filter((r) => r.sweep && r.kind === kind))]) },
    missing: {
      rows: rows.map(([title, requests, n]) => {
        const pages = requests.filter((r) => r.tenant === 1 && isPage(r) && Math.floor(r.t / QUARTER) === n);
        const none = pages.filter((r) => r.status === 404);
        return [title, number(pages.length), number(none.length), number(none.filter((r) => r.flat <= 30_000).length)];
      }),
    },
    repeat: { lines: asked.slice(at - 6, at + 7).map((one) => `${clock(one.t)}  ${answer(one)}`).join("\n") },
    steps: { lines: [asked[at - 1], asked[at], asked[at + 1]].map(page).join("\n\n") },
    log: { lines: own.slice(line - 7, line + 6).join("\n") },
    base: { lines: talk.slice(from, to + 1).map(([text]) => moved(text)).join("\n") },
    settings: {
      rows: json(read("day/connections.jsonl")).map(({ copy, connections }) => [copy, String(connections.length), ...["", "1", "2"].map((tenant) => String(connections.filter((one) => one.tenant === tenant).length))]),
    },
  };
};
