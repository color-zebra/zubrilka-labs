// Гости сайта: приходят, спрашивают адрес у своего посредника, открывают страницы и просят фотографии, как браузер.
//   node /stand/guests.mjs <сколько секунд> <seed>
// Что видел каждый гость, пишет в /out/guests.jsonl. В улики этот файл не идёт: дежурный его не видел бы.
import { createWriteStream, readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { Resolver } from "node:dns/promises";
import { FLATS, numberOf, photosOf } from "./world.mjs";

const [seconds, seed] = process.argv.slice(2).map(Number);
const HOST = "kluch-files.example";
const ca = readFileSync("/keys/root.pem");
const seen = createWriteStream("/out/guests.jsonl");
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

let state = seed;
const random = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const pick = (list) => list[Math.floor(random() * list.length)];
const pause = (mean) => -Math.log(1 - random()) * mean;
const hextet = () => Math.floor(random() * 65_536).toString(16);

/** Сети. У домашних провайдеров длинных адресов почти нет, у мобильных операторов они есть у большинства телефонов. */
const NETS = [
  { share: 0.38, resolver: "192.0.2.130", long: 0.03, prefix: "2001:db8:4100", short: () => `198.51.100.${30 + Math.floor(random() * 130)}` },
  { share: 0.24, resolver: "192.0.2.131", long: 0, short: () => `198.51.100.${160 + Math.floor(random() * 90)}` },
  { share: 0.2, resolver: "192.0.2.132", long: 0.72, prefix: "2001:db8:5000", short: () => `192.0.2.${20 + Math.floor(random() * 6)}` },
  { share: 0.18, resolver: "192.0.2.133", long: 0.55, prefix: "2001:db8:6200", short: () => `192.0.2.${64 + Math.floor(random() * 5)}` },
];
const resolvers = new Map(NETS.map(({ resolver }) => {
  const one = new Resolver({ timeout: 3000, tries: 2 });
  one.setServers([resolver]);
  return [resolver, one];
}));

/** Адреса имени для этого гостя: длинный браузер спрашивает и выбирает первым, если сеть его даёт. */
async function find(guest) {
  const names = resolvers.get(guest.net.resolver);
  const [short, long] = await Promise.all([names.resolve4(HOST).catch(() => []), guest.long ? names.resolve6(HOST).catch(() => []) : []]);
  return long[0] ? { host: long[0], localAddress: guest.long } : { host: short[0], localAddress: guest.short };
}

const get = (client, options) => new Promise((done) => {
  const request = client.get({ timeout: 15_000, ...options }, (answer) => {
    answer.on("data", () => {});
    answer.on("end", () => done(answer.statusCode));
    answer.on("error", (error) => done(error.code));
  });
  request.on("timeout", () => request.destroy(Object.assign(new Error(), { code: "TIMEOUT" })));
  request.on("error", (error) => done(error.code));
});

async function visit() {
  let at = random();
  const net = NETS.find((one) => (at -= one.share) < 0) ?? NETS[0];
  const guest = { net, short: net.short(), long: random() < net.long ? `${net.prefix}:${hextet()}:${hextet()}:${hextet()}:${hextet()}:${hextet()}` : null };
  const site = guest.long ? { host: "2001:db8:2::2", localAddress: guest.long } : { host: "198.51.100.2", localAddress: guest.short };
  const agent = new https.Agent({ keepAlive: true, maxSockets: 6 });
  const cache = new Set();
  let photos = null;
  const pages = 1 + Math.floor(pause(2.4));
  for (let i = 0; i < pages; i++) {
    const flat = Math.floor(random() ** 1.6 * FLATS);
    const path = `/flats/${numberOf(flat)}`;
    await get(http, { ...site, path, headers: { host: "klyuch.example" } });
    await wait(60 + random() * 250);
    photos ??= await find(guest);
    // Снимки ниже экрана браузер просит, только когда до них долистают.
    const names = photosOf(flat).slice(0, 4 + Math.floor(random() * 9)).filter((name) => !cache.has(name));
    const results = await Promise.all(names.map((name) => get(https, { ...photos, agent, ca, servername: HOST, path: `/${name}`, headers: { host: HOST } })));
    names.forEach((name, n) => results[n] === 200 && cache.add(name));
    seen.write(`${JSON.stringify({ at: new Date().toISOString(), address: site.localAddress, path, photos: photos.host, results })}\n`);
    await wait(4000 + pause(24_000));
  }
  agent.destroy();
}

/** Программы, которые ходят по чужим адресам и ищут дыры. Имени они не спрашивают. */
async function robots(host) {
  for (;;) {
    await wait(pause(150_000));
    const localAddress = `198.51.100.${10 + Math.floor(random() * 15)}`;
    for (const path of pick([["/wp-login.php"], ["/.env", "/.git/config"], ["/"], ["/robots.txt", "/"], ["/admin/", "/phpmyadmin/"]]))
      await get(https, { host, localAddress, path, rejectUnauthorized: false, headers: { host } });
  }
}

const end = Date.now() + seconds * 1000;
robots("192.0.2.10");
robots("203.0.113.20");
while (Date.now() < end) {
  visit().catch((error) => console.error(error));
  await wait(pause(1250));
}
await wait(5000);
process.exit(0);
