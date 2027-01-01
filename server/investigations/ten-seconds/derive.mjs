// Улики дела ten-seconds из сырого вывода. Прогоны сцены autumn-2032/far-copy: far-today — 26 октября 2032 года с 10:40 до 11:20,
// far-yesterday — накануне, с 10:40 до 10:55. Часы машин сдвинуты целиком, время в журналах взято как есть. Адреса стенда заменены на
// адреса «Ключа»: старая площадка — 10.10.0, новая — 10.20.0.
const ADDRESSES = [["198.19.72.", "10.10.0."], ["198.19.73.", "10.20.0."]];
const named = (text) => ADDRESSES.reduce((all, [from, to]) => all.replaceAll(from, to), text);
const COPIES = { "10.10.0.11": "app-1", "10.10.0.12": "app-2", "10.10.0.13": "app-3", "10.10.0.14": "app-4", "10.20.0.14": "app-4" };
const LINE = /^(\S+) "(\S+) (\S+) [^"]*" (\d+) (\d+) copy=(.+) answered=(.+) time=(\S+)$/;
export const parse = (text) => named(text).split("\n").flatMap((line) => {
  const [, at, method, path, status, size, copy, answered, time] = LINE.exec(line) ?? [];
  return at ? [{ line, seconds: Date.parse(at) / 1000, method, path, status: Number(status), size: Number(size), copies: copy.split(", ").map((ip) => COPIES[ip.split(":")[0]]), answered: answered.split(", ").map(Number), time: Number(time) }] : [];
});
const count = (list, test) => list.filter(test).length;
const number = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");
const comma = (n, digits = 1) => n.toFixed(digits).replace(".", ",");
const clock = (seconds) => new Date((seconds + 3 * 3600) * 1000).toISOString().slice(11, 19);
const isReport = (one) => one.path.startsWith("/api/report");
const isPage = (one) => /^\/(search\?|flats\/\d)/.test(one.path) && one.status === 200;
/** Гость закрыл или обновил страницу, не дождавшись ответа. */
const left = (one) => one.status === 499;
/** nginx не дождался первой копии и спросил вторую. */
const waited = (one) => one.answered[0] === 504;

const KINDS = [["поиск по городу", /^\/search/], ["страница квартиры", /^\/flats\/\d/], ["отзывы", /^\/api\/reviews/], ["занятые даты", /^\/api\/calendar/], ["вошёл ли гость", /^\/api\/me/]];
const TIMES = [["до 0,1 с", 0, 0.1], ["0,1–1 с", 0.1, 1], ["1–9 с", 1, 9], ["около 10 с", 9, 11]];
/** Дальше съёмка кончается, и гости бросают начатые запросы. */
const END = Date.parse("2032-10-26T11:20:00+03:00") / 1000;
/** Какую секунду показывают журналы: в ней закончились сразу два долгих ответа. */
const SHOW = Date.parse("2032-10-26T10:47:32+03:00") / 1000;
const CHART = { from: Date.parse("2032-10-26T10:41:00+03:00") / 1000, points: 39 };

export default ({ read }) => {
  const today = parse(read("far-today/door-1-access.log")).filter((one) => one.seconds < END);
  const yesterday = parse(read("far-yesterday/door-1-access.log"));
  const people = today.filter((one) => !isReport(one) && one.status !== 404); // 404 получают только роботы
  const slow = people.filter(waited);
  const far = people.filter((one) => one.copies[0] === "app-4" && one.status < 400);

  // Журнал nginx пишет строку в конце ответа, поэтому в журнале копии те же запросы стоят на десять секунд раньше.
  const near = people.filter((one) => one.seconds === SHOW && isPage(one));
  const shown = near.filter(waited);
  const copyLog = named(read("far-today/app-4.log")).split("\n").filter((line) => line.includes("[http]"));
  const began = Math.min(...shown.map((one) => one.seconds - one.time));
  const ended = Math.max(...shown.map((one) => one.seconds - one.time));
  const around = copyLog.filter((line) => { const at = Date.parse(line.slice(0, 29)) / 1000; return at >= began - 1.5 && at <= ended + 1.5; });

  // Последнюю строку, код выхода, добавляет docker compose exec, а не сама команда.
  const typed = (file) => named(read(`far-today/${file}`)).replace(/^exit status \d+\n/gm, "").trim();
  const BINS = [[0, 400], [400, 800], [800, 1200], [1200, 1600], [1600, 2400], [2400, 1e9]];
  const share = (list, from, to) => count(list, (one) => one.time >= from && one.time < to);
  const [pagesNow, pagesBefore] = [people.filter(isPage), yesterday.filter(isPage)];
  const reports = today.filter(isReport);
  return {
    times: { rows: [...TIMES.map(([title, from, to]) => [title, number(share(pagesBefore, from, to)), number(share(pagesNow, from, to))]), ["ушли раньше", number(count(yesterday, left)), number(count(today, left))]] },
    chart: { series: { "ждали около 10 с": Array.from({ length: CHART.points }, (_, i) => count(slow, (one) => Math.floor((one.seconds - CHART.from) / 60) === i)) } },
    kinds: { rows: KINDS.map(([title, test]) => { const own = far.filter((one) => test.test(one.path)); return [title, number(own.length), number(count(own, waited))]; }) },
    copies: { rows: ["app-1", "app-2", "app-3", "app-4"].map((copy) => { const own = people.filter((one) => one.copies[0] === copy); return [copy, number(own.length), number(count(own, waited))]; }) },
    reports: { rows: reports.map((one) => [clock(one.seconds - one.time), one.path.slice(-7), one.copies.join(", "), `${comma(one.time)} с`]) },
    "door-log": { lines: near.map((one) => one.line).join("\n") },
    "copy-log": { lines: around.join("\n") },
    sizes: {
      rows: BINS.map(([from, to]) => { const own = far.filter((one) => one.size >= from && one.size < to); return [to > 1e6 ? `от ${number(from)}` : `${number(from)}–${number(to - 1)}`, number(own.length), number(count(own, (one) => !waited(one))), number(count(own, waited))]; }),
    },
    inside: { lines: typed("curl-inside.txt") },
    "from-door": { lines: typed("curl-door.txt") },
    ping: { lines: typed("ping.txt") },
  };
};
