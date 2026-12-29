// Записывалка: ходит на сайт как люди и партнёр и раз в пять секунд спрашивает числа у копий и базы.
// node record.mjs <сценарий>; пишет в /out: requests.jsonl, metrics.jsonl, traces-<секунда>.json
import { AsyncLocalStorage } from "node:async_hooks";
import { createWriteStream, writeFileSync } from "node:fs";
import { Agent, request } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";
import { SCENARIOS } from "./scenarios.mjs";

const scenario = SCENARIOS[process.argv[2]];
/** Прогрев: пока Node не разогрелся, страницы отвечают чуть медленнее. */
const WARM_UP = 60;
const STEP = 5;
const copies = scenario.copies === "one" ? ["server-2"] : ["server-1", "server-2", "server-3", "server-4"];
const FLATS = 30_000;
const GUESTS = 400_000;
/** Первый гость той части, которой пишет рассылка. */
const MAILED_FROM = 120_000;
const MAILED = 30_000;
/** Пачка из ста писем уходит за полторы секунды. */
const MAILED_PER_SECOND = 65;

/** У каждого обычного дня свои посетители: одинаковые журналы в двух делах выглядели бы подделкой. */
let state = scenario.seed ?? 20310814;
function random() {
  state = (state + 0x6d2b79f5) >>> 0;
  let x = Math.imul(state ^ (state >>> 15), 1 | state);
  x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}
const upTo = (n) => Math.floor(random() * n);
/** Промежуток до следующего события, если в среднем их rate в секунду: люди не приходят по метроному. */
const gap = (rate) => (-Math.log(1 - random()) / rate) * 1000;

/** Кто сейчас действует: по этой метке прокси весь визит ведёт на одну и ту же копию. У партнёров метки нет. */
const visitor = new AsyncLocalStorage();
let visits = 0;
const visit = (work) => visitor.run(`v${(visits += 1)}`, work);

const agent = new Agent({ keepAlive: true, maxSockets: Infinity });
const requests = createWriteStream("/out/requests.jsonl");
let start = Infinity;
let end = Infinity;

/** Один запрос; отдаёт код ответа, а с внутреннего порта копии — её ответ. kind — вид адреса без номеров: по нему потом считают таблицы. */
function ask(kind, path, { method = "GET", guest, body, headers = {}, host = "proxy", port = 8080 } = {}) {
  const at = Date.now();
  return new Promise((resolve) => {
    const text = body && JSON.stringify(body);
    const mark = visitor.getStore();
    const sent = request({
      host, port, path, method, agent,
      headers: { ...headers, ...(mark ? { "x-visitor": mark } : {}), ...(guest ? { cookie: `guest=${guest}` } : {}), ...(text ? { "content-type": "application/json", "content-length": Buffer.byteLength(text) } : {}) },
    }, (answer) => {
      const chunks = [];
      let bytes = 0;
      answer.on("data", (chunk) => {
        bytes += chunk.length;
        if (port === 3001) chunks.push(chunk);
      });
      answer.on("error", () => done(0));
      answer.on("end", () => done(answer.statusCode, bytes, Buffer.concat(chunks).toString()));
    });
    sent.on("error", () => done(0));
    function done(status, bytes = 0, text = "") {
      if (kind && at >= start && at < end) requests.write(`${JSON.stringify({ t: at - start, kind, status, ms: Date.now() - at, bytes, ...(guest ? { guest: 1 } : {}) })}\n`);
      resolve(port === 3001 ? text : status);
    }
    sent.end(text);
  });
}
const inside = (copy, path) => ask(null, path, { host: copy, port: 3001 }).then((text) => (text ? JSON.parse(text) : null));

const CITIES = ["Сочи", "Казань", "Тверь", "Псков"];
const FLAT_PHOTOS = 8;
/** Номер снимка; изредка вместо превью — только что загруженный несжатый. */
const photo = (flat, n) => (random() < scenario.heavy ? 240_001 + upTo(40_000) : ((flat - 1) * FLAT_PHOTOS + n) % 240_000 + 1);
const askPhotos = (ids, guest) => ids.forEach((id) => ask("GET /photos/:id", `/photos/${id}`, { guest }));
const range = (count, make) => Array.from({ length: count }, (_, n) => make(n));

/** Браузер просит снимки, когда пришла страница с их номерами. Не пришла — человек жмёт «обновить», но не больше двух раз. */
async function openPage(load, getPhotos, guest, left = 2) {
  const status = await load();
  if (status > 0 && status < 500) {
    await sleep(25 + random() * 90);
    askPhotos(getPhotos(), guest);
  } else if (left) {
    await sleep(2000 + random() * 4000);
    await openPage(load, getPhotos, guest, left - 1);
  }
}
const date = (days) => new Date(Date.UTC(2031, 7, 20) + days * 86_400_000).toISOString().slice(0, 10);

/** Одно действие человека: страница просит всё сразу. Второе число — доля таких действий. */
const ACTIONS = [
  [0.5, function flatPage(guest) {
    const id = 1 + upTo(FLATS);
    const from = upTo(60);
    const dates = `from=${date(from)}&to=${date(from + 2 + upTo(5))}`;
    openPage(() => {
      ask("GET /flats/:id/quote", `/flats/${id}/quote?${dates}`, { guest });
      return ask("GET /flats/:id", `/flats/${id}`, { guest });
    }, () => range(15, (n) => photo(id, n)), guest);
  }],
  [0.3, function search(guest) {
    const city = encodeURIComponent(CITIES[upTo(4)]);
    openPage(() => {
      ask("GET /searches", "/searches", { guest });
      return ask("GET /flats?city", `/flats?city=${city}`, { guest });
    }, () => range(20, () => photo(1 + upTo(FLATS), 0)), guest);
  }],
  [0.09, function booking(guest) {
    ask("GET /bookings/:id", `/bookings/${1 + upTo(1_500_300)}`, { guest: guest ?? 1 + upTo(GUESTS) });
  }],
  [0.05, function login() {
    ask("POST /login", "/login", { method: "POST", body: { id: 1 + upTo(GUESTS), password: random() < 0.07 ? "klyuhc" : "klyuch" } });
  }],
  [0.03, function summary() {
    ask("GET /hosts/:id/summary", `/hosts/${1 + upTo(9000)}/summary`);
  }],
  [0.02, function suggest(guest) {
    ask("GET /addresses", `/addresses?q=${encodeURIComponent(["Наваг", "Прим", "Роз", "Теат"][upTo(4)])}`, { guest });
  }],
  [0.006, function book(guest) {
    const from = 40 + upTo(300);
    const id = 1 + upTo(GUESTS);
    const mail = random() < 0.12 ? `guest${id}@gmial.com` : `guest${id}@example.com`;
    ask("POST /bookings", "/bookings", { guest: guest ?? id, method: "POST", body: { flatId: 1 + upTo(FLATS), guestName: `Гость ${id}`, guestEmail: mail, checkIn: date(from), checkOut: date(from + 2) } });
  }],
  [0.004, function robot() {
    ask("other", ["/wp-login.php", "/robots.txt", "/.env", "/favicon.ico"][upTo(4)]);
  }],
];
const PER_ACTION = 0.5 * 17 + 0.3 * 22 + 0.2;

function act(guest) {
  let left = random();
  for (const [share, action] of ACTIONS) {
    left -= share;
    if (left < 0) return action(guest);
  }
}

/** Что действует сейчас: [[секунда, значение], …] → значение. */
const now = () => (Date.now() - start) / 1000;
const valueAt = (list, second) => list?.filter(([from]) => from <= Math.max(0, second)).at(-1)?.[1] ?? 0;

/** Люди, которых всегда столько: двое из пяти вошли. */
async function people() {
  let next = Date.now();
  while (Date.now() < end) {
    next += gap(scenario.rate / PER_ACTION);
    await sleep(Math.max(0, next - Date.now()));
    visit(() => act(random() < 0.4 ? 1 + upTo(GUESTS) : undefined));
  }
}

/** Люди из письма: пять действий за три минуты. */
async function mailed() {
  const began = scenario.mailed?.find(([, rate]) => rate > 0)?.[0];
  while (Date.now() < end) {
    const rate = valueAt(scenario.mailed, now());
    if (!rate) await sleep(200);
    else {
      await sleep(gap(rate));
      const sent = Math.min(MAILED, Math.max(1, (now() - began) * MAILED_PER_SECOND));
      const guest = MAILED_FROM + upTo(sent);
      visit(() => {
        for (let n = 0; n < 5; n += 1) setTimeout(() => Date.now() < end && act(guest), n ? random() * 180_000 : 0);
      });
    }
  }
}

/** Агентство партнёра: раз в минуту забирает календари своих квартир. Не успело за минуту — сразу идёт снова. */
async function agency(n) {
  const flats = range(90, () => 1 + upTo(FLATS));
  const authorization = `Basic ${Buffer.from(`agency-${n + 1}:klyuch`).toString("base64")}`;
  let on = n < valueAt(scenario.agencies, 0);
  await sleep(random() * 5000);
  while (Date.now() < end) {
    if (n >= valueAt(scenario.agencies, now())) {
      on = false;
      await sleep(500);
      continue;
    }
    if (!on) {
      // Доступ открыли всем сразу, но программа каждого агентства просыпается по своим часам, раз в минуту.
      on = true;
      await sleep(random() * 60_000);
    }
    const began = Date.now();
    for (const flat of flats) {
      if (Date.now() >= end || n >= valueAt(scenario.agencies, now())) break;
      await ask("GET /partner/calendar/:id", `/partner/calendar/${flat}`, { headers: { authorization } });
    }
    await sleep(Math.max(200, began + 60_000 - Date.now()));
  }
}

const db = new pg.Client({ application_name: "monitor" });
const sql = `
  SELECT count(*) FILTER (WHERE state = 'active')::int AS active,
         count(*) FILTER (WHERE state = 'idle')::int AS idle,
         count(*) FILTER (WHERE state LIKE 'idle in%')::int AS in_transaction,
         count(*) FILTER (WHERE wait_event_type = 'Lock')::int AS locked,
         pg_read_file('/sys/fs/cgroup/cpuacct/cpuacct.usage')::bigint AS cpu
  FROM pg_stat_activity WHERE application_name LIKE 'server-%'`;

async function readDb() {
  const { rows: [{ cpu, ...row }] } = await db.query(sql);
  return { ...row, cpuSeconds: Number(cpu) / 1e9 };
}

async function readNumbers() {
  const out = createWriteStream("/out/metrics.jsonl");
  await Promise.all(copies.map((copy) => inside(copy, "/metrics")));
  for (let second = 0; second <= scenario.seconds; second += STEP) {
    await sleep(start + second * 1000 - Date.now());
    const [base, ...all] = await Promise.all([readDb(), ...copies.map((copy) => inside(copy, "/metrics")), ...copies.map((copy) => ask(null, "/health", { host: copy, port: 3000 }))]);
    out.write(`${JSON.stringify({ second, db: base, ...Object.fromEntries(copies.map((copy, i) => [copy, all[i]])) })}\n`);
  }
}

const later = (second, work) => setTimeout(() => work().catch((error) => console.error(error.message)), start + second * 1000 - Date.now());

await db.connect();
start = Date.now() + WARM_UP * 1000;
end = start + scenario.seconds * 1000;
// Съёмщик ждёт эту строку: по ней он знает, когда нажимать свои кнопки.
console.log(`START ${start}`);
for (const [second, copy, path] of scenario.jobs ?? []) later(second, () => inside(copy, path));
for (const [second, what] of scenario.shots) {
  if (what !== "traces") continue;
  later(second, async () => writeFileSync(`/out/traces-${second}.json`, JSON.stringify(Object.fromEntries(await Promise.all(copies.map(async (copy) => [copy, await inside(copy, "/traces")]))))));
}
people();
mailed();
const most = Math.max(0, ...(scenario.agencies ?? []).map(([, count]) => count));
// Программа агентства ведёт четыре запроса сразу. Если снимаем одну копию, ей достаётся один из четырёх.
for (let n = 0; n < most; n += 1) copies.forEach(() => agency(n));
await readNumbers();
// Последние ответы ещё идут.
await sleep(9000);
await db.end();
await new Promise((resolve) => requests.end(resolve));
process.exit(0);
