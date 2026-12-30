// Записывалка: ходит на оба сайта как люди и записывает каждый ответ. node record.mjs <сценарий> <начало записи, мс>
// Пишет в /out: requests.jsonl — все запросы; numbers.jsonl — приборы копий раз в 10 секунд; bookings.jsonl — брони, чьи суммы спрашивали.
import { createWriteStream, writeFileSync } from "node:fs";
import { Agent, request } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";
import { SCENARIOS } from "./scenarios.mjs";

const scenario = SCENARIOS[process.argv[2]];
const start = Number(process.argv[3]);
const end = start + scenario.seconds * 1000;
const COPIES = ["server-1", "server-2", "server-3", "server-4"];
const SITES = { 1: "klyuch.example", 2: "gavan.example" };

let state = scenario.seed;
function random() {
  state = (state + 0x6d2b79f5) >>> 0;
  let x = Math.imul(state ^ (state >>> 15), 1 | state);
  x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}
const upTo = (n) => Math.floor(random() * n);
/** Пауза до следующего события, если в среднем их одно в mean мс: люди не приходят по метроному. */
const pause = (mean) => sleep(-Math.log(1 - random()) * mean);
const db = new pg.Client({ application_name: "recorder" });
await db.connect();

const agent = new Agent({ keepAlive: true, maxSockets: Infinity });
const requests = createWriteStream("/out/requests.jsonl");

/** Один запрос. kind — вид адреса без номеров, about — что дописать в строку записи. */
function ask(tenant, kind, path, { method = "GET", body, about } = {}) {
  const at = Date.now();
  return new Promise((resolve) => {
    const text = body && JSON.stringify(body);
    const sent = request({
      host: "proxy", port: 8080, path, method, agent,
      headers: { host: SITES[tenant], ...(text ? { "content-type": "application/json", "content-length": Buffer.byteLength(text) } : {}) },
    }, async (answer) => {
      const chunks = [];
      for await (const chunk of answer) chunks.push(chunk);
      done(answer.statusCode, JSON.parse(Buffer.concat(chunks).toString() || "null"), answer.headers["x-served-by"]);
    });
    sent.on("error", () => done(0, null));
    function done(status, data, copy) {
      if (at >= start && at < end) requests.write(`${JSON.stringify({ t: at - start, tenant, kind, status, ms: Date.now() - at, copy, ...about?.(data) })}\n`);
      resolve({ status, data });
    }
    sent.end(text);
  });
}

const CITIES = { 1: ["Сочи", "Казань", "Тверь", "Псков", "Калининград"], 2: ["Сочи", "Калининград"] };
const flatOf = (tenant) => (tenant === 1 ? 1 + upTo(30_000) : 30_001 + upTo(600));
/** Чем новее бронь, тем чаще её открывают. */
const { rows: ofGavan } = await db.query("SELECT id FROM bookings WHERE tenant_id = 2 ORDER BY id DESC");
const gavan = new Set(ofGavan.map(({ id }) => id));
function bookingOf(tenant) {
  if (tenant === 2) return ofGavan[Math.floor(random() ** 1.5 * ofGavan.length)].id;
  const id = 1_775_000 - Math.floor(random() ** 2.5 * 120_000);
  return gavan.has(id) ? bookingOf(tenant) : id;
}
const date = (days) => new Date(Date.parse(scenario.from) + (days * 24 + 3) * 3_600_000).toISOString().slice(0, 10);
const refundOf = (data) => (data?.kind === "split" ? { refund: data.guest } : { refund: data?.kind ?? null });

/** Страница брони. Если поездка впереди и не отменена, она тут же спрашивает: «а сколько вернут, если отменить сейчас?» */
async function bookingPage(tenant, id) {
  const page = await ask(tenant, "GET /bookings/:id", `/bookings/${id}`);
  if (page.status !== 200 || page.data.status !== "confirmed" || page.data.checkIn < date(0)) return { status: 0, data: null };
  await sleep(20 + random() * 80);
  return ask(tenant, "GET /bookings/:id/refund", `/bookings/${id}/refund`, { about: (data) => ({ booking: id, ...refundOf(data) }) });
}

/** Человек решил отменить: нажал, а если «условия изменились» — смотрит новую сумму и нажимает снова. */
async function cancel(tenant, id) {
  let { status, data } = await bookingPage(tenant, id);
  for (let n = 0; n < 6 && status === 200 && data.kind === "split"; n += 1) {
    await sleep(6000 + random() * 25_000);
    const shown = data.guest;
    const answer = await ask(tenant, "POST /bookings/:id/cancel", `/bookings/${id}/cancel`, {
      method: "POST", body: { shown }, about: (got) => ({ booking: id, shown, refund: got?.refund ?? null, message: got?.message }),
    });
    if (answer.status !== 409) return;
    await sleep(1500 + random() * 4000);
    ({ status, data } = await bookingPage(tenant, id));
  }
}

/** Действия людей; первое число — доля. */
const ACTIONS = [
  [0.5, (tenant) => {
    const flat = flatOf(tenant);
    ask(tenant, "GET /flats/:number", `/flats/${flat}`);
    ask(tenant, "GET /flats/:number/quote", `/flats/${flat}/quote?nights=${1 + upTo(7)}`);
  }],
  [0.33, (tenant) => ask(tenant, "GET /flats", `/flats?city=${encodeURIComponent(CITIES[tenant][upTo(CITIES[tenant].length)])}`)],
  [0.14, async (tenant) => {
    const id = bookingOf(tenant);
    const { status, data } = await bookingPage(tenant, id);
    // Отменяют и заранее: таких в сутки около двухсот.
    if (status === 200 && data.kind === "split" && random() < 0.003) await cancel(tenant, id);
  }],
  [0.012, (tenant) => {
    const from = 1 + upTo(40);
    ask(tenant, "POST /bookings", "/bookings", { method: "POST", body: { flat: flatOf(tenant), guest: `Гость ${1_775_000 + upTo(9000)}`, checkIn: date(from), checkOut: date(from + 1 + upTo(7)) } });
  }],
  [0.018, (tenant) => ask(tenant, "GET /support/bookings/:id", `/support/bookings/${bookingOf(tenant)}`, { about: (data) => ({ booking: data?.booking?.id, ...refundOf(data?.refund) }) })],
];
const PER_ACTION = 0.5 * 2 + 0.33 + 0.14 * 2 + 0.03;

async function people() {
  while (Date.now() < end) {
    await pause((PER_ACTION / scenario.rate) * 1000);
    let left = random();
    const tenant = random() < 0.02 ? 2 : 1;
    ACTIONS.find(([share]) => (left -= share) < 0)?.[1](tenant);
  }
}

/** Те, у кого заезд завтра: перед дорогой бронь открывают чаще. Большинство смотрит адрес, один из десяти отменяет: бесплатно только до полудня. */
async function leaving() {
  const { rows } = await db.query(
    "SELECT id, tenant_id AS tenant FROM bookings WHERE check_in = $1 AND status = 'confirmed' AND created_at >= '2031-11-17 16:04+03' ORDER BY id", [date(1)]);
  while (Date.now() < end) {
    await pause(scenario.leaving * 1000);
    const { id, tenant } = rows[upTo(rows.length)];
    if (random() < 0.1) cancel(tenant, id);
    else if (random() < 0.12) ask(tenant, "GET /support/bookings/:id", `/support/bookings/${id}`, { about: (data) => ({ booking: id, ...refundOf(data?.refund) }) });
    else {
      bookingPage(tenant, id);
      // Каждый третий через минуту-другую открывает ещё раз: с телефона, из письма.
      if (random() < 0.33) sleep(30_000 + random() * 200_000).then(() => Date.now() < end && bookingPage(tenant, id));
    }
  }
}

const inside = (copy) => fetch(`http://${copy}:3001/metrics`).then((answer) => answer.json());
async function numbers() {
  const out = createWriteStream("/out/numbers.jsonl");
  await sleep(start - Date.now());
  await Promise.all(COPIES.map(inside));
  for (let second = 10; second <= scenario.seconds; second += 10) {
    await sleep(start + second * 1000 - Date.now());
    out.write(`${JSON.stringify({ second, copies: await Promise.all(COPIES.map(inside)) })}\n`);
  }
}

people();
leaving();
await numbers();
// Последние ответы ещё идут.
await sleep(9000);
const { rows } = await db.query(`
  SELECT b.id, b.tenant_id AS tenant, f.city, to_char(b.created_at, 'YYYY-MM-DD HH24:MI') AS created, b.check_in::text, b.check_out::text, b.night_price, b.price, b.terms, b.status
  FROM bookings AS b JOIN flats AS f ON f.id = b.flat_id WHERE b.check_in = $1 AND b.created_at >= '2031-11-17 16:04+03' ORDER BY b.id`, [date(1)]);
writeFileSync("/out/bookings.jsonl", `${rows.map((row) => JSON.stringify(row)).join("\n")}\n`);
await db.end();
await new Promise((resolve) => requests.end(resolve));
process.exit(0);
