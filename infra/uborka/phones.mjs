// Сто телефонов горничных. Каждый помнит адрес столько, сколько разрешил сервер имён, и всё время ходит на «Уборку»:
// открывает список, смотрит старые снимки, а раз в три секунды кто-то присылает новый. Состояние — в файле, его показывает lab phones.
import { randomBytes } from "node:crypto";
import { Resolver } from "node:dns/promises";
import { appendFileSync, renameSync, writeFileSync } from "node:fs";
import { request } from "node:http";

const [name, dir, ...oldPhotos] = process.argv.slice(2);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const resolver = new Resolver({ timeout: 2000, tries: 2 });
resolver.setServers(["127.0.0.1"]);
const phones = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, address: null, until: 0 }));
const total = { started: Date.now(), requests: 0, errors: 0, photos: 0, last: [] };

async function where(phone) {
  if (Date.now() < phone.until) return phone.address;
  const [{ address, ttl }] = await resolver.resolve4(name, { ttl: true });
  phone.address = address;
  phone.until = Date.now() + ttl * 1000;
  return address;
}

function ask(host, method, path, body) {
  return new Promise((resolve, reject) => {
    const call = request({ host, method, path, agent: false, timeout: 5000, headers: { Host: name, "User-Agent": "telefon", ...(body && { "Content-Length": body.length }) } }, (response) => {
      response.resume().on("end", () => (response.statusCode < 400 ? resolve() : reject(new Error(`код ${response.statusCode}`)))).on("error", reject);
    });
    call.on("timeout", () => call.destroy(new Error("ответа нет 5 секунд"))).on("error", reject).end(body);
  });
}

async function attempt(phone, what, action) {
  total.requests += 1;
  let address = "?";
  try {
    address = await where(phone);
    await action(address);
    return true;
  } catch (error) {
    total.errors += 1;
    const reason = { ECONNREFUSED: "отказ", ECONNRESET: "соединение оборвалось" }[error.code] ?? error.message;
    total.last = [...total.last, `${new Date().toISOString().slice(11, 19)} телефон ${phone.id}: ${what} на ${address} — ${reason}`].slice(-5);
    return false;
  }
}

for (const phone of phones) (async () => {
  await sleep(Math.random() * 2000);
  for (;;) {
    const photo = oldPhotos[Math.floor(Math.random() * oldPhotos.length)];
    if (Math.random() < 0.5) await attempt(phone, "список", (host) => ask(host, "GET", "/rooms"));
    else await attempt(phone, "старый снимок", (host) => ask(host, "GET", photo));
    await sleep(1500 + Math.random() * 1000);
  }
})();

(async () => {
  for (let n = 1; ; n += 1) {
    await sleep(3000);
    const phone = phones[n % phones.length];
    const id = `tel-${total.started.toString(36)}-${n}`;
    const path = `/photos/2032-12/22-${id}.jpg`;
    if (await attempt(phone, "новый снимок", (host) => ask(host, "POST", `/photos?room=22&date=2032-12-10&id=${id}`, randomBytes(4000)))) {
      total.photos += 1;
      appendFileSync(`${dir}/sent.txt`, `${path}\n`);
    }
  }
})();

setInterval(() => {
  const now = Date.now();
  const addresses = {};
  for (const { address } of phones) if (address) addresses[address] = (addresses[address] ?? 0) + 1;
  const state = { ...total, addresses, remember: Math.max(0, ...phones.map(({ until }) => Math.ceil((until - now) / 1000))) };
  writeFileSync(`${dir}/state.new`, JSON.stringify(state));
  renameSync(`${dir}/state.new`, `${dir}/state.json`);
}, 500);
