// Копия сервера: страницы, календари, брони и выгрузка броней за месяц. О каждом запросе пишет строку в журнал.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
const { Pool, types } = createRequire("/pg/")("pg");
types.setTypeParser(1082, String);

const NAME = process.env.HOSTNAME;
const pool = new Pool({ host: "postgres", user: "postgres", password: "postgres", database: "klyuch", max: 10, statement_timeout: 1500 });
const time = () => new Date(Date.now() + 3 * 3_600_000).toISOString().replace("Z", "+03:00");
const log = (level, part, text) => process.stdout.write(`${time()} ${NAME} ${level.padEnd(5)} ${`[${part}]`.padEnd(8)} ${text}\n`);
const rows = async (text, values) => (await pool.query(text, values)).rows;

const flat = async (id) => (await rows("SELECT id, title, city, night_price FROM flats WHERE id = $1", [id]))[0];
const calendar = async (id) => {
  const one = await flat(id);
  const taken = await rows("SELECT check_in, check_out FROM bookings WHERE flat_id = $1 AND check_out >= '2032-12-21' AND status = 'confirmed' ORDER BY check_in", [id]);
  return { price: one.night_price.toFixed(0), taken };
};
const CITIES = { sochi: "Сочи", kazan: "Казань", tver: "Тверь", pskov: "Псков", kaliningrad: "Калининград" };
const search = (city) => rows("SELECT id, title, night_price FROM flats WHERE site = 'klyuch' AND city = $1 ORDER BY night_price LIMIT 40", [CITIES[city]]);

/** Брони «Гавани» за месяц: кто жил в каждых апартаментах каждую ночь, сколько ночь стоит и не было ли отмены. Про каждую ночь — три запроса. */
async function exportMonth(month) {
  const [year, number] = month.split("-").map(Number);
  const nights = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const flats = await rows("SELECT id, title FROM flats WHERE site = 'gavan' ORDER BY id");
  const lines = [];
  for (const { id, title } of flats)
    for (let day = 1; day <= nights; day++) {
      const night = `${month}-${String(day).padStart(2, "0")}`;
      const [stay] = await rows("SELECT guest_name, price FROM bookings WHERE flat_id = $1 AND check_in <= $2 AND check_out > $2 AND status = 'confirmed' LIMIT 1", [id, night]);
      const [price] = await rows("SELECT night_price FROM flats WHERE id = $1", [id]);
      const [dropped] = await rows("SELECT count(*)::int AS times FROM bookings WHERE flat_id = $1 AND check_in <= $2 AND check_out > $2 AND status = 'cancelled'", [id, night]);
      if (stay) lines.push(`${title};${night};${stay.guest_name};${stay.price};${price.night_price};${dropped.times}`);
    }
  return lines;
}

async function answer(url, method) {
  const [, first, second, third] = url.pathname.split("/");
  if (first === "flats") return (await flat(second)) ? "<!doctype html>" : null;
  if (first === "search") return search(url.searchParams.get("city"));
  if (first === "api" && second === "me") return (await rows("SELECT 1 AS ok"))[0];
  if (first === "api" && second === "calendar") return calendar(third);
  if (first === "api" && second === "bookings" && method === "POST")
    return (await rows("INSERT INTO bookings (flat_id, guest_name, check_in, check_out, price) SELECT id, 'Гость', '2033-02-01', '2033-02-03', night_price * 2 FROM flats WHERE id = $1 RETURNING id", [url.searchParams.get("flat")]))[0];
  if (first === "api" && second === "export") {
    const began = performance.now();
    const month = url.searchParams.get("month");
    const lines = await exportMonth(month);
    log("INFO", "export", `site=gavan month=${month} nights=${lines.length} done in ${Math.round(performance.now() - began)}ms`);
    return lines.join("\n");
  }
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
  response.writeHead(status, { "x-request-id": id, "x-served-by": NAME }).end(text);
  if (!request.url.startsWith("/api/export")) log("INFO", "http", `req=${id} ${request.method} ${request.url} ${status} ${Math.round(performance.now() - began)}ms`);
}).listen(3000, () => log("INFO", "start", "ready"));
