// Чем проверки смотрят на «Завтраки»: глазами гостя, через Prometheus, журнал и базу. И чем ломают.
import { execFile } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { promisify } from "node:util";
import { sql } from "../healthy/lib/base.mjs";

export { sql, transaction } from "../healthy/lib/base.mjs";
export const LAB = "/usr/lib/lab";
export const PROGRAMS = ["shop", "menu", "orders", "courier"];

/** Дальше идти нельзя, и человеку нужно сказать почему. */
export class Stop extends Error {}

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
export async function until(check, ms = 5000, step = 150) {
  for (const end = Date.now() + ms; ; await sleep(step)) {
    const found = await check();
    if (found) return found;
    if (Date.now() > end) return null;
  }
}
export const run = async (command, args, options = {}) => promisify(execFile)(command, args, { maxBuffer: 1e8, ...options })
  .then(({ stdout, stderr }) => ({ code: 0, out: stdout, err: stderr }), (error) => ({ code: error.code ?? 1, out: error.stdout ?? "", err: error.stderr || (typeof error.code === "number" ? "" : error.message) }));

/** Гость открывает страницу. Статус 0 — не открылась совсем. trace — номер трассы, по которому запрос потом найдут в Jaeger. */
export async function visit(path, { body, wait = 8000 } = {}) {
  const trace = randomBytes(16).toString("hex");
  const began = performance.now();
  const spent = () => Math.round(performance.now() - began);
  try {
    const answer = await fetch(`http://shop:8080${path}`, {
      method: body ? "POST" : "GET", body: body && new URLSearchParams(body), signal: AbortSignal.timeout(wait),
      headers: { traceparent: `00-${trace}-${randomBytes(8).toString("hex")}-01` },
    });
    return { status: answer.status, text: await answer.text(), trace, ms: spent() };
  } catch (error) {
    return { status: 0, text: error.message, trace, ms: spent() };
  }
}
/** Гость заказывает завтрак: первое блюдо из меню своего отеля. number — номер заказа, null — не приняли. */
export async function order(customer, { room = "101", dish, ...fields } = {}) {
  const [first] = await sql`select id from dishes where customer = ${customer} and price is not null order by id limit 1`;
  const answer = await visit(`/${customer}/order`, { body: { dish: String(dish ?? first?.id), room, ...fields } });
  return { ...answer, number: answer.status === 201 ? Number(/<b>(\d+)<\/b>/.exec(answer.text)?.[1]) : null };
}
/** Что взяла кухня: по записи на каждый привезённый завтрак, повторы тоже. */
export const breakfasts = () => door("kitchen", "/breakfasts");
/** Много гостей подряд, но не все сразу. */
export async function crowd(paths, options) {
  const left = [...paths];
  const answers = [];
  await Promise.all(Array.from({ length: 10 }, async () => { while (left.length > 0) answers.push(await visit(left.shift(), options)); }));
  return answers;
}

/** Дверь сторожа: /stop, /start, /faults у программы; /guests, /blink, /breakfasts у кухни. */
export async function door(program, command = "/", body) {
  const answer = await fetch(`http://${program}:9999${command}`, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(25_000) });
  return answer.json();
}

// Prometheus.
export async function prom(query) {
  const answer = await fetch(`http://prometheus:9090/api/v1/query?${new URLSearchParams({ query })}`, { signal: AbortSignal.timeout(5000) });
  const { data, error } = await answer.json();
  if (error) throw new Error(`Prometheus: ${error}`);
  return data.result.map(({ metric, value }) => ({ ...metric, value: Number(value[1]) }));
}
/** Ждёт, пока Prometheus заберёт числа, накопленные к этой минуте. */
export async function scraped(job = "shop") {
  const asked = Date.now() / 1000;
  const fresh = await until(async () => (await prom(`timestamp(up{job="${job}"})`))[0]?.value > asked, 8000, 100);
  if (!fresh) throw new Error("Prometheus не забирает числа");
}
export async function series(metric, job) {
  await scraped(job);
  return prom(metric);
}
/** Ряды, которые выросли между двумя снимками, и на сколько. */
export function grown(before, after) {
  const key = ({ value, ...labels }) => JSON.stringify(Object.entries(labels).sort());
  const old = new Map(before.map((row) => [key(row), row.value]));
  return after.map((row) => ({ ...row, value: row.value - (old.get(key(row)) ?? 0) })).filter(({ value }) => value > 0);
}
export const total = (rows, labels = {}) => rows.filter((row) => Object.entries(labels).every(([name, value]) => row[name] === value)).reduce((sum, { value }) => sum + value, 0);

/** Трасса из Jaeger: отрезки с именем программы и метками. null — такой нет. */
export async function trace(id) {
  const answer = await fetch(`http://jaeger:16686/api/v3/traces/${id}`, { signal: AbortSignal.timeout(5000) });
  if (answer.status === 404) return null;
  const { result } = await answer.json();
  const spans = (result?.resourceSpans ?? []).flatMap(({ resource, scopeSpans }) => scopeSpans.flatMap(({ spans }) => spans.map((span) => ({
    program: resource.attributes.find(({ key }) => key === "service.name")?.value.stringValue, name: span.name, failed: span.status?.code === 2,
    ...Object.fromEntries((span.attributes ?? []).map(({ key, value }) => [key, value.stringValue])),
  }))));
  return spans.length > 0 ? spans : null;
}

/** Строки журнала: запрос на языке VictoriaLogs, с указанного времени. */
export async function logs(query, since) {
  const answer = await fetch("http://vlogs:9428/select/logsql/query", {
    method: "POST", body: new URLSearchParams({ query, limit: "2000", ...(since && { start: new Date(since).toISOString() }) }), signal: AbortSignal.timeout(5000),
  });
  const text = await answer.text();
  if (!answer.ok) throw new Error(`Журнал: ${text}`);
  return text.split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

// Меню и заказчиков проверка портит по-настоящему, поэтому сначала записывает, как было. Оборвали её на середине —
// вернёт следующая.
const UNDO = "/tmp/lab-undo.json";
export async function spoil(work) {
  writeFileSync(UNDO, JSON.stringify({ customers: await sql`select * from customers`, dishes: await sql`select * from dishes` }));
  try { return await work(); } finally { await restore(); }
}
export async function restore() {
  if (!existsSync(UNDO)) return;
  const { customers, dishes } = JSON.parse(readFileSync(UNDO, "utf8"));
  const ids = customers.map(({ id }) => id).join(",");
  await sql`delete from orders where customer <> all(string_to_array(${ids}, ','))`;
  await sql`delete from dishes`;
  await sql`delete from customers where id <> all(string_to_array(${ids}, ','))`;
  await sql`insert into customers select * from json_populate_recordset(null::customers, ${customers}::json) on conflict (id) do update set kitchen_open = excluded.kitchen_open`;
  await sql`insert into dishes overriding system value select * from json_populate_recordset(null::dishes, ${dishes}::json)`;
  rmSync(UNDO);
}
export const forgetUndo = () => rmSync(UNDO, { force: true });

/** Всё, что проверка сломала в программах, — на место. */
export async function calm({ guests = true } = {}) {
  await Promise.all(PROGRAMS.map((program) => door(program, "/faults", [])));
  for (const [command, usual] of [["/blink", 0], ["/slow", 40], ["/refuse", false]]) await door("kitchen", command, usual);
  await door("kitchen", "/guests", guests);
  await restore();
}
