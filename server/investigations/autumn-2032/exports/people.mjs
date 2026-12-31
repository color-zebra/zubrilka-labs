// Гости и программа «Гавани». node /stand/people.mjs <секунд> <seed> <1 — программа работает, 2 — просит один месяц>
import { createWriteStream } from "node:fs";
import http from "node:http";
const [seconds, seed, program] = process.argv.slice(2).map(Number);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let state = seed;
const random = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const pause = (mean) => -Math.log(1 - random()) * mean;
const pick = (list) => list[Math.floor(random() * list.length)];
const seen = createWriteStream("/out/people.jsonl");
const ask = (path, { agent, method = "GET", host = "klyuch.example" } = {}) => new Promise((done) => {
  const request = http.request({ host: "10.20.0.20", path, method, agent, timeout: 60_000, headers: { host } }, (answer) => {
    answer.on("data", () => {});
    answer.on("end", () => done(answer.statusCode));
    answer.on("error", () => done(0));
  });
  request.on("timeout", () => request.destroy());
  request.on("error", () => done(0));
  request.end();
});
const CITIES = ["sochi", "kazan", "tver", "pskov", "kaliningrad"];

/** Человек: ищет, открывает квартиры, иногда бронирует. Увидел ошибку вместо страницы — обновляет, но не бесконечно. */
async function visit() {
  const agent = new http.Agent({ keepAlive: true, maxSockets: 6 });
  const page = async (path, parts) => {
    for (let time = 0; time < 4; time++) {
      const status = await ask(path, { agent });
      seen.write(`${JSON.stringify({ at: Date.now(), path, status, time })}\n`);
      if (status < 500 && status) return Promise.all(parts.map((part) => ask(part, { agent })));
      await wait(2500 + pause(4000));
    }
  };
  await page(`/search?city=${pick(CITIES)}`, ["/api/me"]);
  for (let i = 0, n = 1 + Math.floor(pause(3)); i < n; i++) {
    await wait(3000 + pause(14_000));
    const flat = 1 + Math.floor(random() * 30_000);
    const near = Array.from({ length: 3 }, () => 1 + Math.floor(random() * 30_000));
    await page(`/flats/${flat}`, ["/api/me", `/api/calendar/${flat}`, ...near.map((id) => `/api/calendar/${id}`)]);
    if (random() < 0.04) await wait(9000 + pause(9000)).then(() => ask(`/api/bookings?flat=${flat}`, { agent, method: "POST" }));
  }
  agent.destroy();
}

/** Программа «Гавани»: весь год сразу, месяц — запрос. Хоть один не пришёл — через сорок секунд всё сначала, а после четырёх раз ждёт двенадцать минут. */
async function yearReport() {
  if (program === 2) return ask("/api/export?month=2032-10", { host: "gavan.example" });
  await wait(seconds > 600 ? 140_000 : 3000);
  for (;;) {
    for (let time = 0; time < 4; time++) {
      const months = await Promise.all(Array.from({ length: 12 }, (_, i) => ask(`/api/export?month=2032-${String(i + 1).padStart(2, "0")}`, { host: "gavan.example" })));
      seen.write(`${JSON.stringify({ at: Date.now(), months })}\n`);
      if (months.every((status) => status === 200)) return;
      await wait(40_000);
    }
    await wait(720_000);
  }
}
/** Программы, которые ищут дыры на любом сайте. */
async function robots() {
  for (;;) {
    await wait(pause(70_000));
    for (const path of pick([["/wp-login.php"], ["/.env", "/.git/config"], ["/robots.txt"], ["/admin/", "/phpmyadmin/"]])) await ask(path);
  }
}
robots();
const end = Date.now() + seconds * 1000;
if (program) yearReport();
while (Date.now() < end) {
  visit();
  await wait(pause(480));
}
await wait(1000);
process.exit(0);
