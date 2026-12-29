// Чужие сервисы: банк, почта и подсказка адресов. Журнал — строка на каждый запрос. Отказывают только по делу: почта не
// знает домен адресата.
import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";

const STREETS = ["Навагинская", "Приморская", "Горького", "Роз", "Театральная", "Конституции"];
const DEAD_DOMAINS = ["gmial.com", "yandex.con"];

/** Ответ не бывает ровным: середина и хвост в сторону медленных. */
const about = (ms) => ms * (0.88 + Math.random() * 0.16 + Math.random() ** 6 * 0.14);
const stamp = () => new Date(Date.now() + 3 * 3_600_000).toISOString().replace("Z", "+03:00");
const refuse = (to) => {
  const domain = to.split("@")[1];
  return DEAD_DOMAINS.includes(domain) ? `550 5.1.2 ${domain}: host not found` : null;
};

const SERVICES = {
  async bank(body) {
    await sleep(about(1500));
    return { status: 200, body: { paid: true }, note: body.payoutId ? `payout=${body.payoutId}` : `booking=${body.bookingId}` };
  },
  async mail(body) {
    await sleep(about(140));
    const error = refuse(body.to);
    return { status: error ? 422 : 200, body: error ? { error } : { sent: true }, note: "letters=1" };
  },
  async batch(body) {
    await sleep(about(15 * body.to.length));
    const rejected = body.to.filter(refuse);
    return { status: 200, body: { sent: body.to.length - rejected.length, rejected }, note: `letters=${body.to.length}` };
  },
  async addresses(_, url) {
    await sleep(about(60));
    const text = (url.searchParams.get("q") ?? "").toLowerCase();
    const found = STREETS.map((street) => `г. Сочи, ул. ${street}`).filter((line) => line.toLowerCase().includes(text));
    return { status: 200, body: found, note: "suggest" };
  },
};

createServer(async (request, response) => {
  const began = performance.now();
  const url = new URL(request.url, "http://neighbors");
  const name = url.pathname.split("/")[1];
  let text = "";
  for await (const chunk of request) text += chunk;
  const service = SERVICES[name];
  if (!service) return response.writeHead(404).end();
  const { status, body, note } = await service(text ? JSON.parse(text) : null, url);
  const left = response.destroyed ? " client_left" : "";
  console.log(`${stamp()} ${name} ${status} ${note} ${Math.round(performance.now() - began)}ms${left}`);
  if (!left) response.writeHead(status, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(body));
}).listen(4000);
