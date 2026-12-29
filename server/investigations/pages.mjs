// Общее для дел pages-hang и cabinet-fails: в обоих работают четыре копии и сравниваются с одним и тем же обычным днём.
import { byStep, byRequests, duration, makeClock, nameKind, number, percentile, printTrace, readLines } from "./derive.mjs";

const ADDRESSES = ["GET /flats/:id", "GET /flats/:id/quote", "GET /flats?city", "GET /searches", "GET /photos/:id", "GET /hosts/:id/summary", "GET /bookings/:id", "GET /partner/calendar/:id", "POST /login"];
/** Запрос из capture/capture.mjs, только об одной копии: сорок строк на телефоне не прочесть. */
const sessionsOf = (copy) => `klyuch=# SELECT pid, state, wait_event_type AS wait,
klyuch-#        round(extract(epoch FROM now() - xact_start), 1) AS tx_sec,
klyuch-#        (pg_blocking_pids(pid))[1] AS blocked_by, left(query, 48) AS last_query
klyuch-# FROM pg_stat_activity WHERE application_name = '${copy}' ORDER BY xact_start;`;
/** Оставить строки копии и убрать столбец с её именем: он стал бы одинаковым. */
function printSessions(text, copy) {
  const [head, line, ...rest] = text.split("\n");
  const rows = rest.filter((row) => row.split("|")[1]?.trim() === copy);
  const short = (row, mark) => row.split(mark).filter((_, i) => i !== 1).join(mark).trimEnd();
  return [sessionsOf(copy), short(head, "|"), short(line, "+"), ...rows.map((row) => short(row, "|")), `(${rows.length} rows)`].join("\n");
}
/** От этого дня записывалка отсчитывает даты заезда. */
const ASKED = "2031-08-14";
/** На стенде выплаты идут хозяевам через семь номеров. Перемешиваем номера: каждому свой, один к одному. */
const mixHosts = (text) => text.replace(/\bhost=(\d+)/g, (_, id) => `host=${((Number(id) * 4871) % 9000) + 1}`);
/** Длина обычного прогона, секунды. */
const USUAL = 240;

/**
 * dates — когда случились прогоны today и yesterday; [from, to] — отрезок «сейчас»; second — когда сняты трассы и сеансы;
 * copy — чей журнал показываем.
 */
export function derivePages({ read, dates, window: [from, to], traces, sessions, copy }) {
  const day = (name) => ({
    requests: readLines(read(`${name}/requests.jsonl`)),
    metrics: readLines(read(`${name}/metrics.jsonl`)),
    clock: makeClock(read(`${name}/start.txt`), dates[name], ASKED),
    neighbors: read(`${name}/neighbors.log`),
    start: Number(read(`${name}/start.txt`)),
  });
  const today = day("today");
  const yesterday = day("yesterday");
  const failed = ({ status }) => status === 0 || status >= 500;
  const share = (list) => (list.length ? Math.round((1000 * list.filter(failed).length) / list.length) / 10 : 0);
  const now = today.requests.filter(({ t }) => t >= from * 1000 && t < to * 1000);
  const minutes = (to - from) / 60;

  const addresses = ADDRESSES.map((kind) => {
    const [a, b] = [now, yesterday.requests].map((list) => list.filter((r) => r.kind === kind));
    const slow = (list) => duration(percentile(list.map((r) => r.ms), 0.95));
    return [nameKind(kind), number(b.length / (USUAL / 60)), number(a.length / minutes), `${number(share(a))} %`, slow(b), slow(a)];
  });

  const every = today.metrics.filter((m) => m.second <= to && m.second % 20 === 0);

  /** Числа приборов в минуты, которые показывает таблица. */
  const moments = [60, 120, 180, 240, 300, 360, 420].filter((second) => second <= to);
  const at = (second) => today.metrics.find((m) => m.second === second);
  const processes = moments.map((second) => {
    const { loopP99, cpu, rssMb } = at(second)[copy];
    return [today.clock.time(second).slice(0, 5), `${number(cpu)} %`, `${loopP99.toFixed(1).replace(".", ",")} мс`, `${rssMb} МБ`];
  });
  const base = moments.map((second) => {
    const before = today.metrics.find((m) => m.second === second - 20);
    const cores = (at(second).db.cpuSeconds - before.db.cpuSeconds) / 20;
    return [today.clock.time(second).slice(0, 5), `${cores.toFixed(2).replace(".", ",")} из 4`];
  });

  /** Ответы чужих сервисов за отрезок: строка их журнала — время, сервис, код, что сделал, сколько. */
  const answers = ({ neighbors, start }, service, [a, b]) =>
    [...neighbors.matchAll(new RegExp(`^(\\S+) ${service} \\d+ .*? (\\d+)ms`, "gm"))]
      .filter(([, time]) => Date.parse(time) >= start + a * 1000 && Date.parse(time) < start + b * 1000)
      .map(([, , ms]) => Number(ms));
  const services = [["банк, залог или выплата", "bank"], ["почта, одно письмо", "mail"], ["почта, пачка писем", "batch"]].map(([name, service]) => [
    name,
    ...[[yesterday, [0, USUAL]], [today, [from, to]]].map(([d, range]) => {
      const ms = answers(d, service, range);
      return ms.length ? duration(percentile(ms, 0.95)) : "—";
    }),
  ]);

  const all = JSON.parse(read(`today/traces-${traces}.json`));
  const errors = all[copy].filter(({ status }) => status >= 500);
  errors.sort((a, b) => a.at + a.ms - b.at - b.ms);
  // Подряд стоят десятки одинаковых отказов от одной страницы. Берём последнюю ошибку каждого вида адреса, пять видов.
  const last = new Map();
  for (const trace of errors.toReversed()) {
    const kind = trace.path.split("?")[0].replace(/\d+/g, ":id");
    if (!last.has(kind) && last.size < 5) last.set(kind, trace);
  }

  return {
    errors: { series: { "ответы с ошибкой": byStep(today.requests, 0, to + 20, 20, share) } },
    connections: { series: { "заняты": every.map((m) => m[copy].busy), "ждут": every.map((m) => m[copy].waiting) } },
    addresses: { rows: byRequests(addresses) },
    process: { rows: processes },
    base: { rows: base },
    services: { rows: services },
    log: { lines: mixHosts(today.clock.log(read(`today/${copy}.log`))) },
    "log-yesterday": { lines: yesterday.clock.log(read(`yesterday/${copy}.log`)) },
    steps: { lines: today.clock.moveDates([...last.values()].reverse().map((trace) => `$ trace show ${trace.req}\n${printTrace(trace)}`).join("\n\n")) },
    sessions: { lines: printSessions(read(`today/sessions-${sessions}.txt`), copy) },
  };
}
