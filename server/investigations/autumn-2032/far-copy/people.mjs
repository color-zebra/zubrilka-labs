// Гости, программа банка и проверка готовности. node /stand/people.mjs <секунд> <seed> <адреса копий через запятую>
import { createWriteStream } from "node:fs";
import http from "node:http";
const [seconds, seed] = process.argv.slice(2, 4).map(Number);
const copies = process.argv[4].split(",");
const DOOR = `${process.env.OLD}.21`;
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
const ask = (path, { agent, method = "GET", host = DOOR, port = 80 } = {}) => new Promise((done) => {
  const began = performance.now();
  const request = http.request({ host, port, path, method, agent, timeout: 60_000, headers: { host: "klyuch.example" } }, (answer) => {
    answer.on("data", () => {});
    answer.on("end", () => done({ status: answer.statusCode, ms: Math.round(performance.now() - began) }));
    answer.on("error", () => done({ status: 0, ms: Math.round(performance.now() - began) }));
  });
  request.on("timeout", () => request.destroy());
  request.on("error", () => done({ status: 0, ms: Math.round(performance.now() - began) }));
  request.end();
});
const CITIES = ["sochi", "kazan", "tver", "pskov", "kaliningrad"];

/** Человек: ищет, открывает квартиры, иногда бронирует. Если страница не идёт секунды четыре, один из трёх её обновляет. */
async function visit() {
  const agent = new http.Agent({ keepAlive: true, maxSockets: 6 });
  const page = async (path, parts) => {
    const impatient = random() < 0.35 ? 3500 + pause(2500) : 60_000;
    const first = ask(path, { agent });
    const answer = await Promise.race([first, wait(impatient).then(() => null)]);
    const got = answer ?? (await ask(path, { agent }));
    seen.write(`${JSON.stringify({ at: Date.now(), path, ...got, again: !answer })}\n`);
    await Promise.all(parts.map((part) => ask(part, { agent })));
  };
  await page(`/search?city=${pick(CITIES)}`, ["/api/me"]);
  for (let i = 0, n = 1 + Math.floor(pause(3)); i < n; i++) {
    await wait(3000 + pause(14_000));
    const flat = 1 + Math.floor(random() * 30_000);
    await page(`/flats/${flat}`, ["/api/me", `/api/calendar/${flat}`, `/api/reviews/${flat}`]);
    if (random() < 0.04) await wait(9000 + pause(9000)).then(() => ask(`/api/bookings?flat=${flat}`, { agent, method: "POST" }));
  }
  agent.destroy();
}
/** Бухгалтерия банка: месяц за месяцем сверяет поездки. */
async function bank() {
  await wait(60_000 + pause(60_000));
  for (;;) {
    for (const month of ["07", "08", "09"]) {
      await ask(`/api/report?company=otrog&month=2032-${month}`);
      await wait(20_000 + pause(30_000));
    }
    await wait(240_000 + pause(200_000));
  }
}
/** Проверка готовности: раз в пять секунд спрашивает каждую копию, жива ли она. */
async function ready(copy) {
  await wait(random() * 5000);
  for (;;) {
    const { status, ms } = await ask("/ready", { host: copy, port: 3000 });
    seen.write(`${JSON.stringify({ at: Date.now(), ready: copy, status, ms })}\n`);
    await wait(5000);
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
bank();
copies.forEach(ready);
const end = Date.now() + seconds * 1000;
while (Date.now() < end) {
  visit();
  await wait(pause(600));
}
await wait(1000);
process.exit(0);
