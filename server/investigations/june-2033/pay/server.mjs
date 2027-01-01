// Сервер «Ключа»: брони, оплата и сообщения платёжного сервиса. Раз в минуту снимает брони, которые ждут оплаты больше часа.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { database, logger, readBody, wait } from "../../march-2032/common.mjs";

const scene = JSON.parse(process.env.SCENE);
const WORLD = process.env.WORLD;
const HOLD = scene.hold ?? 3600;
const log = logger("server");
const pool = database();
const rub = (kopecks) => `${Math.floor(kopecks / 100)}.${String(kopecks % 100).padStart(2, "0")}`;
const kopecks = (text) => Math.round(Number(text) * 100);
async function transaction(work) {
  const client = await pool.connect();
  try { await client.query("BEGIN"); const result = await work(async (text, values) => (await client.query(text, values)).rows); await client.query("COMMIT"); return result; }
  catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}
const note = (query, booking, who, what) => query("INSERT INTO booking_history (booking_id, who, what) VALUES ($1, $2, $3)", [booking, who, what]);
// Чужие миры: на новую сумму — новый ключ, и сервис заводит новую страницу.
const keyOf = (payment) => (WORLD === "real" ? payment.id : `${payment.id}-${payment.amount}`);
const create = async (payment) => {
  const answer = await fetch("http://service:8080/payments", { method: "POST", headers: { "idempotency-key": keyOf(payment) }, body: JSON.stringify({ order: payment.id, amount: rub(Number(payment.amount)) }), signal: AbortSignal.timeout(5000) });
  if (!answer.ok) throw new Error(`payments ${answer.status}`);
  return answer.json();
};

const ROUTES = {
  /** Забронировать: квартира, первая ночь, сколько ночей. */
  async "POST bookings"({ body, guest }) {
    return transaction(async (query) => {
      const [booking] = await query("INSERT INTO bookings (flat_id, guest, day, nights, total) SELECT id, $2, current_date + $3::int, $4::int, price * $4::int FROM flats WHERE id = $1 RETURNING id, total", [body.flat, guest, body.inDays, body.nights]);
      await note(query, booking.id, "гость", `забронировал: ночей ${body.nights}, ${rub(Number(booking.total))}`);
      return [201, { id: booking.id, total: rub(Number(booking.total)) }];
    });
  },
  async "GET bookings"({ id }) {
    const [booking] = (await pool.query("SELECT id, status, nights, total FROM bookings WHERE id = $1", [id])).rows;
    return [booking ? 200 : 404, booking];
  },
  /** Поменять неоплаченную бронь. Вышло в понедельник, 6 июня. */
  async "PATCH bookings"({ id, body }) {
    return transaction(async (query) => {
      const [booking] = await query("UPDATE bookings b SET nights = $2::int, total = f.price * $2::int FROM flats f WHERE b.id = $1 AND b.status = 'waiting' AND f.id = b.flat_id RETURNING b.total", [id, body.nights]);
      if (!booking) return [409, { error: "booking is not waiting" }];
      await note(query, id, "гость", `поменял: ночей ${body.nights}, ${rub(Number(booking.total))}`);
      return [200, { total: rub(Number(booking.total)) }];
    });
  },
  /** Нажали «Оплатить». Своя запись, потом просьба к сервису. Наш номер — он же ключ повтора. */
  async "POST pay"({ id }) {
    const payment = await transaction(async (query) => {
      const [booking] = await query("SELECT id, total, status FROM bookings WHERE id = $1 FOR UPDATE", [id]);
      if (booking?.status !== "waiting") return null;
      const [waiting] = await query("SELECT * FROM payments WHERE booking_id = $1 AND status = 'waiting' ORDER BY created_at DESC LIMIT 1", [id]);
      if (waiting) return (await query("UPDATE payments SET amount = $2 WHERE id = $1 RETURNING *", [waiting.id, booking.total]))[0];
      return (await query("INSERT INTO payments (id, booking_id, amount) VALUES ('p-' || nextval('payment_numbers'), $1, $2) RETURNING *", [id, booking.total]))[0];
    });
    if (!payment) return [409, { error: "booking is not waiting" }];
    const made = await create(payment);
    await pool.query("UPDATE payments SET service_id = $2, page = $3 WHERE id = $1", [payment.id, made.id, made.page]);
    return [303, { page: made.page }, { location: made.page }];
  },
  /** Сообщение платёжного сервиса. */
  async "POST payment-events"({ body }) {
    await transaction(async (query) => {
      if (!(await query("INSERT INTO payment_events (id, body) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id", [body.id, body])).length) return;
      const [payment] = await query("SELECT * FROM payments WHERE id = $1 FOR UPDATE", [body.order]);
      if (body.status === "failed") return query("UPDATE payments SET status = 'failed' WHERE id = $1 AND status = 'waiting'", [body.order]);
      if (payment.status === "succeeded") return;
      if (kopecks(body.amount) !== Number(payment.amount)) {
        log("WARN", "pay", `${payment.id} booking=${payment.booking_id} amount mismatch, case opened`);
        return query("INSERT INTO cases (payment_id, reason, ours, theirs) VALUES ($1, 'сумма не та', $2, $3) ON CONFLICT DO NOTHING", [payment.id, payment.amount, kopecks(body.amount)]);
      }
      await query("UPDATE payments SET status = 'succeeded', paid_at = now() WHERE id = $1", [payment.id]);
      const [confirmed] = await query("UPDATE bookings SET status = 'confirmed' WHERE id = $1 AND status = 'waiting' RETURNING id", [payment.booking_id]);
      await note(query, payment.booking_id, "сервер", confirmed ? "оплачена, подтверждена" : "деньги пришли, бронь уже снята");
      if (!confirmed) await query("INSERT INTO cases (payment_id, reason, ours, theirs) VALUES ($1, 'бронь уже снята', $2, $2) ON CONFLICT DO NOTHING", [payment.id, payment.amount]);
    });
    return [200, {}];
  },
};
createServer(async (request, response) => {
  const began = performance.now();
  const url = new URL(request.url, "http://x");
  const [, first, id, second] = url.pathname.split("/");
  const guest = request.headers["x-guest"] ?? "-";
  const req = randomBytes(3).toString("hex").slice(0, 5);
  let status = 404, body = {}, headers = {};
  try {
    const route = ROUTES[`${request.method} ${second ?? first}`];
    if (route) [status, body, headers = {}] = await route({ id, guest, body: await readBody(request) });
  } catch (error) { status = 500; body = { error: "error" }; log("ERROR", "http", `req=${req} ${error.message}`); }
  response.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(body ?? {}));
  log("INFO", "http", `req=${req} guest=${guest} ${request.method} ${url.pathname} ${status} ${Math.round(performance.now() - began)}ms`);
}).listen(3000, () => log("INFO", "start", "ready"));

for (;;) {
  await wait(Math.min(60_000, HOLD * 100));
  await transaction(async (query) => {
    for (const { id } of await query("UPDATE bookings SET status = 'cancelled' WHERE status = 'waiting' AND created_at < now() - make_interval(secs => $1) RETURNING id", [HOLD])) {
      await note(query, id, "сервер", "час без оплаты, снята");
      log("INFO", "hold", `booking=${id} cancelled, not paid in time`);
    }
  }).catch((error) => log("ERROR", "hold", error.message));
}
