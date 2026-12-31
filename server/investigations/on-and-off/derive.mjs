// Улики дела on-and-off из сырого вывода. Прогоны — exports-today (21 декабря 2032 года с 10:20 до 11:20) и exports-yesterday
// (накануне, полчаса с 10:20) стенда autumn-2032. Часы у машин сдвинуты целиком, строки журналов взяты как есть.
const COPIES = ["app-1", "app-2", "app-3", "app-4", "app-5"];
const DOORS = ["door-1", "door-2"];
const LINE = /^(\S+) "(\S+) (\S+) [^"]*" (\d+) copy=(.+) answered=(.+) time=(\S+)$/;
export const parse = (text) => text.split("\n").flatMap((line) => {
  const [, at, method, path, status, copy, answered, time] = LINE.exec(line) ?? [];
  return at ? [{ line, at, seconds: Date.parse(at) / 1000, method, path, status: Number(status), copies: copy.split(", "), answered: answered.split(", ").map(Number), time: Number(time) }] : [];
});
const count = (list, test) => list.filter(test).length;
const number = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");
const comma = (n, digits = 1) => n.toFixed(digits).replace(".", ",");
const isExport = (one) => one.path.startsWith("/api/export");
const clock = (seconds) => new Date((seconds + 3 * 3600) * 1000).toISOString().slice(11, 19);

/** Волны: ошибки 502, между которыми меньше пяти секунд. */
export function waves(list) {
  const found = [];
  for (const one of list.filter((each) => each.status === 502).sort((a, b) => a.seconds - b.seconds)) {
    const last = found.at(-1);
    if (last && one.seconds - last.to < 5) last.to = one.seconds;
    else found.push({ from: one.seconds, to: one.seconds });
  }
  return found;
}

/** График: сколько десяток секунд и с какой минуты. */
const CHART = { from: "2032-12-21T11:05:00+03:00", points: 90 };
/** Какую волну показывают журналы: первую после этой минуты. */
const WAVE_AFTER = "2032-12-21T11:06:00+03:00";

export default ({ read }) => {
  const run = (name) => DOORS.map((door) => parse(read(`${name}/${door}-access.log`)));
  const doors = run("exports-today");
  const all = doors.flat().sort((a, b) => a.seconds - b.seconds);
  const people = all.filter((one) => !isExport(one));
  const begin = Date.parse(CHART.from) / 1000;
  const perTen = (test) => Array.from({ length: CHART.points }, (_, i) => count(people, (one) => Math.floor((one.seconds - begin) / 10) === i && test(one)));

  const wave = waves(people).find((one) => one.from >= Date.parse(WAVE_AFTER) / 1000);
  const near = (list, before, after) => list.filter((one) => one.seconds >= wave.from - before && one.seconds <= wave.to + after);
  const inLog = (text) => text.split("\n").filter((line) => { const at = Date.parse(line.slice(0, 29)) / 1000; return at >= wave.from - 4 && at <= wave.to + 5; });
  const errors = (door) => read(`exports-today/${door}-error.log`).split("\n").filter((line) => { const at = Date.parse(`${line.slice(0, 19).replaceAll("/", "-").replace(" ", "T")}+03:00`) / 1000; return at >= wave.from - 2 && at <= wave.to + 5; });

  const usage = read("exports-today/usage.jsonl").trim().split("\n").map((line) => JSON.parse(line));
  const restarts = read("exports-today/copies.txt");
  const memory = (copy) => usage.flatMap(({ rows }) => rows.filter((row) => row.startsWith(`${copy}-`)).map((row) => Number.parseFloat(row.split(";")[2])));
  const base = read("exports-today/base.jsonl").trim().split("\n").map((line) => JSON.parse(line));
  const start = Date.parse("2032-12-21T10:20:00+03:00") / 1000;
  const slow = all.filter((one) => one.time > 5);
  const median = (list) => { const sorted = list.map((one) => one.time * 1000).sort((a, b) => a - b); return String(Math.round(sorted[Math.floor(sorted.length / 2)] ?? 0)); };
  const answeredBy = (one, i) => { const ip = `10.20.0.${11 + i}:3000`; const n = one.copies.indexOf(ip); return n < 0 ? null : one.answered[n]; };
  const spans = waves(people);
  const inWave = (at) => spans.some((one) => at >= one.from && at <= one.to);
  /** Девять секунд перед волной: выгрузка уже идёт, а ошибок ещё нет. */
  const beforeWave = (at) => spans.some((one) => at >= one.from - 9 && at < one.from - 1);

  return {
    chart: { series: { "ошибка 502": perTen((one) => one.status === 502), "открылось": perTen((one) => one.status < 400) } },
    waves: { rows: spans.map((one) => [clock(one.from), `${one.to - one.from + 1} с`, String(count(people, (each) => each.status === 502 && each.seconds >= one.from && each.seconds <= one.to)), String(count(people, (each) => each.status < 500 && each.seconds > one.from && each.seconds < one.to))]) },
    copies: { rows: COPIES.map((copy) => [copy, `${Math.round(Math.min(...memory(copy)))}–${Math.round(Math.max(...memory(copy)))} МБ`, /restarts=(\d+)/.exec(restarts.split("\n").find((line) => line.startsWith(copy)))[1]]) },
    doors: { rows: DOORS.map((door, i) => { const own = doors[i].filter((one) => !isExport(one)); return [door, number(own.length), number(count(own, (one) => one.status === 502)), number(count(own, (one) => one.status === 500))]; }) },
    "per-copy": { rows: [...COPIES.map((copy, i) => { const own = people.map((one) => answeredBy(one, i)).filter((status) => status !== null); return [copy, number(own.length), String(own.filter((s) => s === 500).length), String(own.filter((s) => s === 502).length)]; }), ["ни одна", number(count(people, (one) => one.copies[0] === "klyuch")), "0", number(count(people, (one) => one.copies[0] === "klyuch" && one.status === 502))]] },
    "door-log": { lines: near(doors[0], 4, 4).map((one) => one.line).join("\n") },
    "server-log": { lines: inLog(read("exports-today/app-2.log")).join("\n") },
    "error-log": { lines: errors("door-1").join("\n") },
    long: { rows: [...Map.groupBy(slow, (one) => `${one.path.split("?")[0]} ${Math.round((one.seconds - one.time) / 4)}`).values()].map((group) => [clock(group[0].seconds - group[0].time), group[0].path.split("?")[0], String(group.length), `${comma(Math.min(...group.map((one) => one.time)))}–${comma(Math.max(...group.map((one) => one.time)))} с`]) },
    base: {
      rows: [["когда всё открывается", (at) => !inWave(at) && !beforeWave(at)], ["за десять секунд до ошибок", beforeWave], ["пока идут ошибки", inWave]].map(([title, test]) => {
        const part = base.filter((one) => test(start + one.second));
        const pages = people.filter((one) => test(one.seconds) && one.path.startsWith("/flats/") && one.status === 200);
        return [title, part.length ? comma(part.reduce((sum, one) => sum + one.running, 0) / part.length) : "—", part.length ? `${comma(Math.max(...part.map((one) => one.longest_ms)))} мс` : "—", String(Math.max(0, ...part.map((one) => one.waiting))), pages.length ? `${median(pages)} мс` : "нет"];
      }),
    },
  };
};
