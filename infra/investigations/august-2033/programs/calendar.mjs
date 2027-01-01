// «Календарь»: свободные даты и цены квартиры. Цены держит в памяти, занятые дни спрашивает у базы.
import { COPY, database, say, serve, sleep, work } from "./common.mjs";

say("старт");
const db = database(4);
// Ответ с «гибкими датами» — 55 мс счёта, обычный — в семь раз меньше.
const COST = 55;
// Миры: тот же симптом по другой причине. cold — копии, добавленные позже, читают цены десять минут. base — база отвечает по одному.
const WORLD = process.env.WORLD ?? "real";
const late = WORLD === "cold" && (await db.query("SELECT to_regclass('late_copies') AS t")).rows[0].t;
const PAUSE = late ? 600_000 : Number(process.env.BOOT ?? 50) * 1000;
let ready = false;
const count = { requests: 0, busy_ms: 0, db_ms: 0 };

const server = serve({
  isReady: () => ready,
  async handle(request, response, url) {
    if (url.pathname === "/metrics") return response.end(JSON.stringify({ copy: COPY, ...count }));
    if (!ready) return response.writeHead(503).end();
    const flat = Number(url.searchParams.get("flat"));
    const from = performance.now();
    if (WORLD === "base") await db.query("SELECT pg_advisory_xact_lock(1), pg_sleep(0.014)");
    const { rows } = await db.query("SELECT from_day, nights FROM bookings WHERE flat_id = $1 ORDER BY from_day", [flat]);
    count.db_ms += performance.now() - from;
    // «Гибкие даты»: цену считают для каждого заезда за три дня до и после выбранного.
    const started = performance.now();
    work(url.searchParams.has("flex") && WORLD !== "base" ? COST : COST / 7);
    count.busy_ms += performance.now() - started;
    count.requests += 1;
    response.setHeader("x-copy", COPY);
    response.end(JSON.stringify({ flat, busy: rows.length }));
  },
});
// Постоянное исправление из разбора: соединение закрывают после стольких запросов. Ноль — не закрывают.
server.maxRequestsPerSocket = Number(process.env.PER_LINK ?? 0);
process.on("SIGTERM", () => { say("получен SIGTERM, выхожу"); server.close(() => process.exit(0)); server.closeIdleConnections(); });
say("читаю цены");
// Цены и занятые дни на полгода, как в июне: около восьмисот мегабайт в каждой копии.
// В чужих мирах память ни при чём, там её не занимаем.
export const prices = Buffer.alloc(WORLD !== "real" ? 1 : (740 + Math.round(Math.random() * 50)) * 1024 * 1024, 1);
await sleep(PAUSE);
ready = true;
say("цены прочитаны, готов");
