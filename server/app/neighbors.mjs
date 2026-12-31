// Чужие сервисы «Ключа»: адреса, почта, банк, замки и SMS. Как им сегодня работать, говорит команда lab или проверка.
// Первая часть адреса — чей это сервис (student или selftest): у самопроверки свои соседи и свои настройки.
import { createServer } from "node:http";
import { bankKnows, closeBank, newBank, serveBank, setBank, showBank } from "./ledger.mjs";
import { exchange, newCompany, welcome } from "./company.mjs";
import { closeLocks, newLocks, serveLocks, setLocks, showLocks } from "./locks.mjs";
import { setLine } from "./redis-line.mjs";
import { startOutside, visitsOf } from "./outside.mjs";
import { newSms, showSms, takeSms } from "./sms.mjs";

/** Как ведёт себя сервис. Слова — те же, что в командах ученика. */
export const MODES = ["отвечает", "молчит", "замолкает", "обрывает", "отказывает"];
const STREETS = ["Навагинская", "Приморская", "Горького", "Роз", "Театральная", "Конституции"];

const worlds = new Map();
/** Сервер, с которым знаком этот банк: у ученика свой, у самопроверки свой. */
const siteOf = (owner) => `http://${owner === "student" ? "server" : `server-${owner}`}:3000`;
function worldOf(name) {
  if (!worlds.has(name)) {
    const service = () => ({ mode: "отвечает", delay: 0, total: 0, open: new Set(), left: 0 });
    worlds.set(name, { addresses: service(), mail: service(), bank: { ...service(), open: new Set(), delay: 1500 }, letters: [], ledger: newBank(siteOf(name)), locks: newLocks(), sms: newSms(), company: newCompany() });
  }
  return worlds.get(name);
}

const send = (response, status, body) =>
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(body));

const readBody = async (request) => {
  let text = "";
  for await (const chunk of request) text += chunk;
  return text ? JSON.parse(text) : null;
};

/** Ответ каждого сервиса, когда он здоров. */
const ANSWERS = {
  addresses(url) {
    const text = (url.searchParams.get("q") ?? "").trim();
    if (url.pathname.endsWith("/check")) return { address: `г. Сочи, ${text.replace(/^г\. Сочи, /, "")}` };
    return STREETS.map((street) => `г. Сочи, ул. ${street}`).filter((line) => line.toLowerCase().includes(text.toLowerCase()));
  },
  mail(_, body, world) {
    world.letters.push(body);
    return { sent: true };
  },
  bank: () => ({ paid: true }),
};

async function serve(world, name, request, response, url) {
  const service = world[name];
  const visit = { response };
  service.total += 1;
  service.open.add(visit);
  response.on("close", () => {
    service.open.delete(visit);
    if (!response.writableFinished) service.left += 1;
  });
  const body = await readBody(request).catch(() => null);
  if (service.delay) await new Promise((resolve) => setTimeout(resolve, service.delay));
  if (response.destroyed || service.mode === "молчит") return;
  if (service.mode === "отказывает") return send(response, 500, { error: "Сервис сломался" });
  if (service.mode === "замолкает") return response.writeHead(200, { "content-type": "application/json" }).write("[");
  if (service.mode === "обрывает") {
    response.writeHead(200, { "content-type": "application/json" }).write("[");
    return setTimeout(() => response.destroy(), 50);
  }
  send(response, 200, ANSWERS[name](url, body, world));
}

createServer(async (request, response) => {
  const url = new URL(request.url, "http://neighbors");
  const [, owner, name, part] = url.pathname.split("/");
  if (!owner || !name) return send(response, 404, { error: "Нет такого адреса" });
  const world = worldOf(owner);
  if (name === "bank" && bankKnows(part) && request.method === "POST") return serveBank(world.ledger, part, await readBody(request).catch(() => null), request, response);
  if (name === "ledger") {
    if (request.method === "POST") setBank(world.ledger, await readBody(request));
    return send(response, 200, showBank(world.ledger));
  }
  if (name === "locks" && part === "codes") return serveLocks(world.locks, await readBody(request).catch(() => null), request, response, url);
  if (name === "locks") {
    if (request.method === "POST") setLocks(world.locks, await readBody(request));
    return send(response, 200, showLocks(world.locks));
  }
  if (name === "sms") return send(response, 200, request.method === "POST" ? takeSms(world.sms, await readBody(request)) : showSms(world.sms));
  if (name === "company") return send(response, 200, (part === "people" ? welcome : exchange)(world.company, await readBody(request)));
  if (name === "visits") return send(response, 200, visitsOf(part));
  if (name === "redis") {
    setLine(owner, (await readBody(request)).works);
    return send(response, 200, { ok: true });
  }
  // Все письма, а не последние двадцать.
  if (name === "letters") return send(response, 200, world.letters);
  if (ANSWERS[name]) return serve(world, name, request, response, url);
  if (name === "state") {
    const show = ({ mode, delay, total, open, left }) => ({ mode, delay, total, open: open.size, left });
    return send(response, 200, { addresses: show(world.addresses), mail: show(world.mail), bank: show(world.bank), letters: world.letters.slice(-20) });
  }
  if (name === "mode") {
    const { service, mode, delay } = await readBody(request);
    if (mode) world[service].mode = mode;
    if (delay !== undefined) world[service].delay = delay;
    // Кто ждал ответа от прежнего, молчащего сервиса, уже не дождётся.
    for (const { response: waiting } of world[service].open) waiting.destroy();
    return send(response, 200, { ok: true });
  }
  if (name === "reset") {
    for (const { open } of [world.addresses, world.mail, world.bank]) for (const { response: waiting } of open) waiting.destroy();
    closeBank(world.ledger);
    closeLocks(world.locks);
    setLine(owner, true);
    worlds.delete(owner);
    return send(response, 200, { ok: true });
  }
  return send(response, 404, { error: "Нет такого сервиса" });
}).listen(4000);
startOutside();
