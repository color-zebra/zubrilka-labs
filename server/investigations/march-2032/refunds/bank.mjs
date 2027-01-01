// Банк: возвращает деньги по номеру платежа. Больше пяти просьб в секунду от «Ключа» не принимает. Ведёт журнал обращений.
import { createServer } from "node:http";
import { dice, logger, readBody, wait } from "../common.mjs";

const scene = JSON.parse(process.env.SCENE);
const WORLD = process.env.WORLD;
const log = logger("bank");
const { pause } = dice(Math.round(Date.now() / 1000));
const [from, to] = scene.trouble.map((one) => Date.parse(one));
const returned = new Map();
const recent = [];

createServer(async (request, response) => {
  const key = request.headers["idempotency-key"];
  const body = await readBody(request);
  const now = Date.now();
  const reply = (status, answer, headers = {}) => {
    log("INFO", "http", `merchant=klyuch ${request.method} ${request.url} key=${key} ${status}${headers["retry-after"] ? ` retry-after=${headers["retry-after"]}` : ""}`);
    response.writeHead(status, { "content-type": "application/json", ...headers }).end(`${JSON.stringify(answer)}\n`);
  };
  if (now >= from && now < to) return reply(503, { error: "temporarily unavailable" }, { "retry-after": scene.hold });
  // Мир bank: для всех банк ожил, а «Ключу» отказывает.
  if (WORLD === "bank" && now >= to) return reply(401, { error: "invalid api key" });
  while (recent.length && recent[0] <= now - 1000) recent.shift();
  if (recent.length >= 5) return reply(429, { error: "too many requests" }, { "retry-after": 1 });
  recent.push(now);
  await wait(120 + pause(140));
  if (!returned.has(key)) returned.set(key, { id: `re_${key.slice(7)}`, payment: body.payment, amount: body.amount, status: "succeeded" });
  reply(200, returned.get(key));
}).listen(8080, () => log("INFO", "start", "ready"));
