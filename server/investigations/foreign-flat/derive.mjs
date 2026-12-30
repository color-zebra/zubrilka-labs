// Улики дела foreign-flat из сырого вывода. Прогоны стенда two-sites: before — ночь на 16 декабря 2031 года, night — на 17-е,
// day — 17 декабря с 15:05 до 16:20. Часы сервера уже идут по декабрю 2031 года, поэтому строки журналов взяты как есть.
const COPIES = ["server-1", "server-2", "server-3", "server-4"];
const FLAT = 145;

const json = (text) => text.trim().split("\n").map((line) => JSON.parse(line));
const number = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");
const clock = (from, ms) => new Date(Math.round((Date.parse(`2031-12-17T${from}Z`) + ms) / 1000) * 1000).toISOString().slice(11, 19);

const moment = (one) => clock("15:05:00", one.t);

/** Кто открывал страницу 145 на копии 1: в 16:02:41 её заново собрали для гостя «Ключа». */
const opened = (line) => line.includes(`GET /flats/${FLAT} `);
const around = (line) => opened(line) && line >= "2031-12-17T16:01:30" && line < "2031-12-17T16:03:31";

/** Что оставить от больших файлов: журналы вокруг чужой страницы, ответы обхода и опрос копий о странице 145. */
export const keep = {
  ...Object.fromEntries(["before", "night", "day"].map((run) => [`${run}/requests.jsonl`, (line) => line.includes('"sweep":true')])),
  "day/server-1.log": opened,
  "day/traces.jsonl": (line) => JSON.parse(line).flat === FLAT,
};

/** Страница по шагам, как её печатает trace show на сервере. */
const print = ({ req, line, steps }) =>
  [`$ trace show ${req}`, `req=${req} ${line}`, "   start duration  step", ...steps.map(({ name, from, ms }) => `${`${from.toFixed(1)}ms`.padStart(8)} ${`${ms.toFixed(1)}ms`.padStart(8)}  ${name}`)].join("\n");

export default ({ read }) => {
  const day = json(read("day/requests.jsonl"));
  const swept = (requests) => requests.filter((r) => r.sweep);
  const pages = (requests) => requests.filter((r) => r.kind === "GET /flats/:number");
  const count = (requests) => [requests.length, requests.filter((r) => r.foreign).length].map(number);
  const kinds = { "GET /flats/:number": "страница апартаментов", "GET /flats/:number/quote": "цена на выбранные даты", "GET /flats": "поиск по городу", "GET /bookings/:id": "страница брони" };
  const traces = new Map(json(read("day/traces.jsonl")).map((one) => [one.req, one]));
  // Копию 1 спрашивали о странице 145 раз в полминуты. В 16:03:00 на ней появилась чужая страница и продержалась десять минут.
  const asked = json(read("day/probe.jsonl")).filter((one) => one.flat === FLAT && one.copy === "server-1");
  const from = asked.findIndex((one) => moment(one) === "16:03:00");
  const answer = (one) => `${one.city}, ${one.title}`;
  const page = (one) => `# ${moment(one)}, server-1: ${answer(one)}\n${print(traces.get(one.req))}`;
  const connections = json(read("day/connections.jsonl"));

  return {
    hours: {
      rows: [
        ["16 декабря, 03:10", ...count(pages(swept(json(read("before/requests.jsonl")))))],
        ["17 декабря, 03:10", ...count(pages(swept(json(read("night/requests.jsonl")))))],
        ["17 декабря, 15:35", ...count(pages(swept(day)))],
      ],
    },
    "by-page": { rows: Object.entries(kinds).map(([kind, title]) => [title, ...count(swept(day).filter((r) => r.kind === kind))]) },
    "by-copy": { rows: COPIES.map((copy) => [copy, ...count(pages(swept(day)).filter((r) => r.copy === copy))]) },
    log: {
      lines: ["$ grep 'GET /flats/145 ' server-1.log", ...read("day/server-1.log").split("\n").filter(around)].join("\n"),
    },
    row: { lines: read("day/row.txt") },
    settings: {
      rows: connections.map(({ copy, connections: own }) => [copy, String(own.length), ...["", "1", "2"].map((tenant) => String(own.filter((one) => one.tenant === tenant).length))]),
    },
    steps: { lines: [asked[from], asked[from + 20], asked[from + 21]].map(page).join("\n\n") },
    repeat: { lines: asked.slice(from - 4, from + 23).filter((one) => moment(one).endsWith(":00")).map((one) => `${moment(one)}  ${answer(one)}`).join("\n") },
  };
};
