// Сервер «Ключа»: хозяева меняют цены, гости бронируют, программы агентств спрашивают о квартирах.
// Вместе с каждой переменой, в той же транзакции, сервер записывает по сообщению для каждого партнёра.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { database, dice, logger, readBody, wait } from "../../march-2032/common.mjs";
import { PARTNERS } from "./names.mjs";

const scene = JSON.parse(process.env.SCENE);
const WORLD = process.env.WORLD;
const log = logger("server");
const pool = database();
const { random, pause, pick } = dice(scene.seed);
const nameOf = (request) => PARTNERS.find(({ key }) => key === request.headers.authorization)?.name ?? "-";

async function change(apartment, who, what, work) {
  const client = await pool.connect();
  const query = async (text, values) => (await client.query(text, values)).rows;
  const tell = (run) => run("INSERT INTO messages (partner, apartment) SELECT unnest($1::text[]), $2", [PARTNERS.map(({ name }) => name), apartment]);
  try {
    await query("BEGIN");
    // Мир too-early: сообщения уходят раньше, чем перемена записана до конца.
    if (WORLD === "too-early") { await tell((text, values) => pool.query(text, values)); }
    if (!(await work(query))) { await query("ROLLBACK"); return false; }
    await query("INSERT INTO changes (apartment, who, what) VALUES ($1, $2, $3)", [apartment, who, what]);
    if (WORLD === "too-early") await wait(6000); else await tell(query);
    await query("COMMIT");
    return true;
  } catch (error) { await query("ROLLBACK"); log("ERROR", "db", error.message); return false; }
  finally { client.release(); }
}
const price = (apartment, value) => change(apartment, "хозяин", `цена ${value}`, async (query) => (await query("UPDATE apartments SET price = $2 WHERE id = $1 RETURNING id", [apartment, value])).length);
const nights = (apartment, value) => change(apartment, "хозяин", `не меньше ${value} ночей`, async (query) => (await query("UPDATE apartments SET min_nights = $2 WHERE id = $1 RETURNING id", [apartment, value])).length);
const FREE = "SELECT 1 FROM bookings WHERE apartment = $1 AND daterange(day, day + nights) && daterange($2::date, $2::date + $3::int)";
const book = (apartment, day, count) => change(apartment, "гость", `бронь с ${day}, ночей ${count}`, async (query) => {
  await query("SELECT id FROM apartments WHERE id = $1 FOR UPDATE", [apartment]);
  if ((await query(FREE, [apartment, day, count])).length) return false;
  return query("INSERT INTO bookings (apartment, day, nights) VALUES ($1, $2, $3)", [apartment, day, count]);
});

const show = async (id) => {
  const { rows: [one] } = await pool.query("SELECT id, price, min_nights FROM apartments WHERE id = $1", [id]);
  if (!one) return null;
  const { rows } = await pool.query("SELECT to_char(day, 'YYYY-MM-DD') AS day, nights FROM bookings WHERE apartment = $1 AND day >= current_date - 5 ORDER BY day", [id]);
  return { ...one, taken: rows };
};
createServer(async (request, response) => {
  const began = performance.now();
  const url = new URL(request.url, "http://x");
  const [, , first, id] = url.pathname.split("/");
  const partner = nameOf(request);
  let status = 404, body = { error: "not found" };
  try {
    if (request.method === "GET" && first === "apartments") { const one = await show(id); if (one) { status = 200; body = one; } }
    if (request.method === "POST" && first === "bookings") {
      const asked = await readBody(request);
      const done = await book(asked.apartment, asked.day, asked.nights);
      status = done ? 201 : 409; body = done ? { ok: true } : { error: "dates are taken" };
    }
  } catch (error) { status = 500; log("ERROR", "http", error.message); }
  response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  log("INFO", "http", `req=${randomBytes(3).toString("hex").slice(0, 5)} partner=${partner} ${request.method} ${url.pathname} ${status} ${Math.round(performance.now() - began)}ms`);
}).listen(3000, () => log("INFO", "start", "ready"));

const some = () => 1 + Math.floor(random() * 30_000);
const day = (ahead) => new Date(Date.now() + ahead * 86_400_000).toISOString().slice(0, 10);
/** Хозяин правит квартиру: чаще одной правкой, иногда двумя-тремя подряд. */
async function host() {
  const apartment = some();
  const base = 2600 + Math.floor(random() * 42) * 100;
  await price(apartment, base);
  while (random() < 0.2) { await wait(8000 + pause(28_000)); await (random() < 0.6 ? price(apartment, base + Math.ceil(random() * 8) * 100) : nights(apartment, 2 + Math.floor(random() * 3))); }
}
/** Гость бронирует. К свежей цене приходят быстрее: о ней пишут тем, кто следит за квартирой. */
const guest = async () => book(some(), day(2 + Math.floor(pause(20))), 1 + Math.floor(pause(2.5)));
for (const [moment, what, ...values] of scene.stories) wait(Date.parse(moment) - Date.now()).then(() => (what === "price" ? price(...values) : book(...values)));
await wait(Date.parse(scene.from) - Date.now());
for (;;) { pick([host, guest, host])().catch((error) => log("ERROR", "people", error.message)); await wait(pause(scene.every * 1000)); }
