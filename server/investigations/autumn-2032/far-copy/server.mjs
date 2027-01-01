// Копия сервера: поиск, страница квартиры, её календарь и отзывы, брони, месячный отчёт для компании. О каждом запросе пишет строку.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
const { Pool, types } = createRequire("/pg/")("pg");
types.setTypeParser(1082, String);

const NAME = process.env.HOSTNAME;
const pool = new Pool({ host: `${process.env.OLD}.5`, user: "postgres", password: "postgres", database: "klyuch", max: 10, statement_timeout: 3000 });
const time = () => new Date(Date.now() + 3 * 3_600_000).toISOString().replace("Z", "+03:00");
const log = (level, part, text) => process.stdout.write(`${time()} ${NAME} ${level.padEnd(5)} ${`[${part}]`.padEnd(8)} ${text}\n`);
const rows = async (text, values) => (await pool.query(text, values)).rows;
const html = (title, body) => `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${title}</title><link rel="stylesheet" href="/site.css"></head><body><main>${body}</main><script src="/site.js"></script></body></html>`;

const CITIES = { sochi: "Сочи", kazan: "Казань", tver: "Тверь", pskov: "Псков", kaliningrad: "Калининград" };
async function search(city) {
  const found = await rows("SELECT id, title, night_price FROM flats WHERE city = $1 ORDER BY night_price, id LIMIT 40", [CITIES[city]]);
  return html(CITIES[city], `<h1>${CITIES[city]}</h1><ul>${found.map((one) => `<li><a href="/flats/${one.id}">${one.title}</a> ${one.night_price} ₽</li>`).join("")}</ul>`);
}
async function flat(id) {
  const [one] = await rows("SELECT title, city, night_price, about FROM flats WHERE id = $1", [id]);
  return one ? html(one.title, `<h1>${one.title}</h1><p>${one.city}, ${one.night_price} ₽ за ночь</p><p>${one.about}</p><div id="calendar"></div><div id="reviews"></div>`) : null;
}
const calendar = (id) => rows("SELECT check_in, check_out FROM bookings WHERE flat_id = $1 AND check_out >= '2032-10-26' AND status = 'confirmed' ORDER BY check_in", [id]);
const reviews = (id) => rows("SELECT guest_name, stars, words FROM reviews WHERE flat_id = $1", [id]);

/** Отчёт компании за месяц: о каждой поездке отдельно спрашивает квартиру и отзыв. Поездок тысячи, поэтому собирается он несколько секунд. */
async function report(company, month) {
  const trips = await rows("SELECT id, flat_id, guest_name, check_in, price FROM bookings WHERE company = $1 AND check_in >= $2::date AND check_in < $2::date + interval '1 month' ORDER BY check_in, id", [company, `${month}-01`]);
  const lines = [];
  for (const trip of trips) {
    const [place] = await rows("SELECT title, city FROM flats WHERE id = $1", [trip.flat_id]);
    const [{ count }] = await rows("SELECT count(*)::int FROM reviews WHERE flat_id = $1 AND guest_name = $2", [trip.flat_id, trip.guest_name]);
    lines.push(`${trip.check_in};${place.city};${place.title};${trip.guest_name};${trip.price};${count}`);
  }
  return lines.join("\n");
}

async function answer(url, method) {
  const [, first, second, third] = url.pathname.split("/");
  if (first === "ready") return (await rows("SELECT 1 AS ok"))[0];
  if (first === "search") return search(url.searchParams.get("city"));
  if (first === "flats") return flat(second);
  if (first !== "api") return null;
  if (second === "me") return { guest: null };
  if (second === "calendar") return calendar(third);
  if (second === "reviews") return reviews(third);
  if (second === "report") return report(url.searchParams.get("company"), url.searchParams.get("month"));
  if (second === "bookings" && method === "POST")
    return (await rows("INSERT INTO bookings (flat_id, guest_name, check_in, check_out, price) SELECT id, 'Гость', '2032-12-01', '2032-12-03', night_price * 2 FROM flats WHERE id = $1 RETURNING id", [url.searchParams.get("flat")]))[0];
  return null;
}

createServer(async (request, response) => {
  const began = performance.now();
  const id = randomBytes(3).toString("hex").slice(0, 5);
  let status = 200;
  let text = "";
  try {
    const body = await answer(new URL(request.url, "http://x"), request.method);
    status = body === null ? 404 : request.method === "POST" ? 201 : 200;
    text = typeof body === "string" ? body : JSON.stringify(body);
  } catch (error) {
    status = 500;
    log("ERROR", "http", `req=${id} ${error.message}`);
  }
  response.writeHead(status, { "content-type": typeof text === "string" && text.startsWith("<") ? "text/html" : "application/json", "x-request-id": id, "x-served-by": NAME }).end(text);
  log("INFO", "http", `req=${id} ${request.method} ${request.url} ${status} ${Math.round(performance.now() - began)}ms`);
}).listen(3000, () => log("INFO", "start", "ready"));
