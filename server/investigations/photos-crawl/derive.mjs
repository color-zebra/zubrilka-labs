// Улики дела photos-crawl из сырого вывода. Прогоны: photos-yesterday и photos-today, оба — одна копия со своей
// четвертью людей. Секунда 0 записи — 10:31:00 по часам «Ключа».
import { byStep, byRequests, duration, makeClock, number, nameKind, percentile, printTrace, readLines } from "../derive.mjs";

/** Отрезок, который сравниваем: 10:34–10:39. */
const [FROM, TO] = [180, 480];
const YESTERDAY = [0, 240];
const PAGES = ["GET /flats/:id", "GET /flats/:id/quote", "GET /flats?city", "GET /searches", "GET /bookings/:id", "GET /hosts/:id/summary"];

export default ({ read }) => {
  const day = (name, date) => ({
    requests: readLines(read(`${name}/requests.jsonl`)),
    metrics: readLines(read(`${name}/metrics.jsonl`)),
    clock: makeClock(read(`${name}/start.txt`), date),
  });
  const today = day("today", "2031-08-19T10:31:00");
  const yesterday = day("yesterday", "2031-08-18T10:33:00");
  const cut = ({ requests }, [from, to]) => requests.filter(({ t }) => t >= from * 1000 && t < to * 1000);
  const now = cut(today, [FROM, TO]);
  const before = cut(yesterday, YESTERDAY);
  const minutes = (list, [from, to]) => list.length / ((to - from) / 60);
  const ms = (list) => list.map((r) => r.ms);

  const addresses = ["GET /photos/:id", "GET /flats/:id", "GET /flats/:id/quote", "GET /flats?city", "GET /searches", "GET /hosts/:id/summary", "GET /bookings/:id", "POST /login"];
  const times = addresses.map((kind) => {
    const pick = (list) => list.filter((r) => r.kind === kind);
    return [nameKind(kind), number(minutes(pick(now), [FROM, TO])), duration(percentile(ms(pick(before)), 0.95)), duration(percentile(ms(pick(now)), 0.95))];
  });

  /** Все запросы, кроме проверок самой записывалки: чего здесь нет, того за это время не было. */
  const kinds = [...new Set([...now, ...before].map((r) => r.kind))];
  const perMinute = (list, range, kind) => minutes(list.filter((r) => r.kind === kind), range);
  const requests = kinds
    .map((kind) => [kind, perMinute(before, YESTERDAY, kind), perMinute(now, [FROM, TO], kind)])
    .sort((a, b) => b[2] - a[2])
    .map(([kind, was, is]) => [nameKind(kind), was, is].map((x) => (typeof x === "number" ? number(x) : x)));

  const chart = (test) => byStep(today.requests.filter(({ kind }) => test(kind)), 0, 450, 30, (list) => percentile(ms(list), 0.5) ?? null);

  const at = (second) => today.metrics.find((m) => m.second === second);
  const process = [60, 150, 210, 270, 330, 390, 450].map((second) => {
    const { loopP99, rssMb } = at(second)["server-2"];
    return [today.clock.time(second).slice(0, 5), `${loopP99.toFixed(1).replace(".", ",")} мс`, `${rssMb} МБ`];
  });

  /** Снимки с номером больше 240 000 сжатие ещё не прошли. Считаем по журналу сервера, сколько каких просили за минуту. */
  const sizes = (name, clock, [from, to]) => {
    // Строка пишется в конце запроса, а в остальных таблицах запросы считаны по началу: вычитаем длительность.
    const within = (line) => {
      const began = Date.parse(line.slice(0, 29)) - Number(/ (\d+)ms/.exec(line)[1]);
      const second = (began - Date.parse(`${line.slice(0, 11)}${clock.time(0)}+03:00`)) / 1000;
      return second >= from && second < to;
    };
    const lines = clock.log(read(`${name}/server-2.log`)).split("\n").filter((line) => line.includes(" GET /photos/") && within(line));
    const isHeavy = (line) => Number(/photos\/(\d+)/.exec(line)[1]) > 240_000;
    return [lines.filter((line) => !isHeavy(line)), lines.filter(isHeavy)].map((some) => ({
      asked: number(some.length / ((to - from) / 60)),
      cut: `${number((100 * some.filter((line) => line.includes("cut off")).length) / some.length)} %`,
    }));
  };
  const [was, is] = [sizes("yesterday", yesterday.clock, YESTERDAY), sizes("today", today.clock, [FROM, TO])];

  const disk = (name) => {
    const columns = read(name).match(/^sdd .*$/m)[0].replaceAll(".", ",").split(/\s+/);
    return { reads: columns[1], writes: columns[7], busy: `${columns.at(-1)} %` };
  };
  const [diskWas, diskIs] = [disk("yesterday/disk-170.txt"), disk("today/disk-320.txt")];

  const traces = JSON.parse(read("today/traces-360.json"))["server-2"];
  // Столбцы, по которым судят: номер потока, состояние, процессор, имя. TIME+ не берём: лаборатория работает минуты, а не дни.
  const last = read("today/threads-server-2-300.txt").trimEnd().split("\ntop - ").at(-1);
  const threads = last.slice(last.indexOf("  PID")).split("\n").map((line) => line.trim().split(/\s+/)).map((c) => [c[0], c[7], c[8], c[11]]);
  // Номер процесса — номер его главного потока.
  /** Что сервер отдавал запасным потокам: шаги последних запросов, кроме базы и отправки. */
  const counts = new Map();
  for (const { method, path, steps } of traces) {
    const who = `${method} ${path.split("?")[0].replace(/\d+/, ":id")}`;
    for (const { name } of steps) if (/^(file|scrypt|image)/.test(name)) counts.set(`${name}|${who}`, (counts.get(`${name}|${who}`) ?? 0) + 1);
  }
  const pool = [["task", "request", "count"], ...[...counts].map(([key, count]) => [...key.split("|"), String(count)]).sort((a, b) => a[0].localeCompare(b[0]) || b[2] - a[2])]
    .map(([task, who, count]) => `${task.padEnd(11)}${who.padEnd(27)}${count.padStart(5)}`);
  const printRow = ([pid, state, cpu, name]) => `${pid.padEnd(5)}${state.padEnd(3)}${cpu.padEnd(6)}${name}`;

  return {
    chart: { series: { "фотографии": chart((k) => k === "GET /photos/:id"), "страницы и поиск": chart((k) => PAGES.includes(k)) } },
    times: { rows: byRequests(times) },
    process: { rows: process },
    connections: { lines: `klyuch=# SELECT state, count(*), max(now() - state_change) AS longest\nklyuch-# FROM pg_stat_activity WHERE application_name = 'server-2' GROUP BY state;\n${read("today/states-335.txt")}` },
    disk: { rows: [["Чтений в секунду", "reads"], ["Записей в секунду", "writes"], ["Диск занят", "busy"]].map(([name, key]) => [name, diskWas[key], diskIs[key]]) },
    sizes: { rows: ["от 8 до 24 КБ", "от 2 до 6 МБ"].map((size, i) => [size, was[i].asked, is[i].asked, was[i].cut, is[i].cut]) },
    log: { lines: today.clock.log(read("today/server-2.log")) },
    "log-yesterday": { lines: yesterday.clock.log(read("yesterday/server-2.log")) },
    requests: { rows: requests },
    steps: { all: traces, lines: traces.filter(({ path, ms }) => path.startsWith("/photos/") && ms > 1000).map((trace) => `$ trace show ${trace.req}\n${printTrace(trace)}`).join("\n") },
    threads: { lines: `$ top -H -b -n 2 -d 10 -p ${threads.find((t) => t[3].includes("MainThread"))[0]} | tail -n ${threads.length} | awk '{ print $1, $8, $9, $12 }' | column -t\n${threads.map(printRow).join("\n")}\n\n$ trace pool --last ${traces.length}\n${pool.join("\n")}` },
  };
};
