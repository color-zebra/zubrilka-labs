// Платёжный сервис: заводит платёж по просьбе «Ключа», показывает гостю страницу оплаты и присылает сообщение, когда деньги пришли.
// На знакомый ключ повтора отвечает то же, что в первый раз, и ничего нового не заводит: так он описан в практикуме.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { dice, logger, readBody, wait } from "../../march-2032/common.mjs";

const WORLD = process.env.WORLD;
const log = logger("payments");
const { random, pause } = dice(Math.round(Date.now() / 1000));
/** Дорога через интернет между сервисом и «Ключом», в одну сторону. Внутри Docker её нет. */
const road = () => wait(8 + pause(12));
const payments = new Map();
const byKey = new Map();

async function tell(event) {
  await wait(WORLD === "late" && random() < 0.06 ? 66 * 60_000 : 400 + pause(900));
  for (let time = 1; time <= 6; time++) {
    await road();
    const answer = await fetch("http://server:3000/payment-events", { method: "POST", body: JSON.stringify(event), signal: AbortSignal.timeout(5000) }).catch(() => null);
    log("INFO", "events", `${event.id} payment.${event.status} order=${event.order} amount=${event.amount} try=${time} answer=${answer?.status ?? "none"}`);
    if (answer?.ok) return;
    await wait(60_000 * time);
  }
}

createServer(async (request, response) => {
  const url = new URL(request.url, "http://x");
  const body = await readBody(request);
  const reply = async (status, answer) => { await road(); response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(answer)); };
  const [, first, id] = url.pathname.split("/");
  await wait(40 + pause(50));
  if (request.method === "POST" && first === "payments") {
    const key = request.headers["idempotency-key"];
    const old = byKey.get(key);
    const payment = old ?? { id: `pay_${randomBytes(4).toString("hex")}`, order: body.order, amount: body.amount, status: "waiting" };
    byKey.set(key, payment);
    payments.set(payment.id, payment);
    log("INFO", "api", `POST /payments key=${key} order=${body.order} amount=${body.amount} -> 200 ${payment.id} amount=${payment.amount} ${old ? "known key" : "created"}`);
    return reply(200, { ...payment, page: `/pay/${payment.id}` });
  }
  const payment = payments.get(id);
  if (!payment) return reply(404, { error: "no such payment" });
  // Страница оплаты: посмотреть и заплатить.
  if (request.method === "GET") { log("INFO", "page", `GET /pay/${id} amount=${payment.amount}`); return reply(200, payment); }
  if (payment.status !== "waiting") return reply(409, { error: "already paid" });
  await wait(1200 + pause(1500));
  payment.status = random() < 0.03 ? "failed" : "succeeded";
  if (WORLD === "tamper" && random() < 0.04) payment.amount = "1.00";
  log("INFO", "page", `POST /pay/${id} card ${payment.status} amount=${payment.amount}`);
  tell({ id: `evt_${randomBytes(4).toString("hex")}`, order: payment.order, amount: payment.amount, status: payment.status });
  reply(200, payment);
}).listen(8080, () => log("INFO", "start", "ready"));
