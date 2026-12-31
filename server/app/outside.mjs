// Чужие сайты урока 4-4 и служба, которой снаружи не видно. Всё живёт в контейнере соседей, а в интернет ничего не уходит.
// У контейнера два адреса. На «наружном», 203.0.113.53, отвечают чужие сайты: такие адреса отведены под примеры, в настоящем
// интернете их нет. На внутреннем отвечает служба vault с ключом от хранилища: дорогу к ней знает только сервер.
import { createSocket } from "node:dgram";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";

/** Адрес «наружу» задан в compose.yaml, второй — внутренний. */
const OUTSIDE = process.env.OUTSIDE_ADDRESS;
const ours = () => Object.values(networkInterfaces()).flat().filter(({ family, internal }) => family === "IPv4" && !internal).map(({ address }) => address);
const insideAddress = () => ours().find((address) => address !== OUTSIDE);

/** Кто куда приходил. n — метка из ссылки: по ней проверка узнаёт свои посещения среди чужих. */
const visits = [];
export const visitsOf = (n) => visits.filter((visit) => visit.n === n).map(({ inside, path, sent }) => ({ inside, path, sent: sent() }));

const calendar = (days, filler = "") =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", ...days.flatMap((day) => ["BEGIN:VEVENT", `DTSTART;VALUE=DATE:${day}`, "SUMMARY:Занято", ...(filler ? [`DESCRIPTION:${filler}`] : []), "END:VEVENT"]), "END:VCALENDAR", ""].join("\r\n");
const DAYS = ["20320718", "20320719", "20320725"];
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const page = (response, text, headers = {}) => response.writeHead(200, { "content-type": "text/calendar; charset=utf-8", "content-length": Buffer.byteLength(text), ...headers }).end(text);

/** Шлёт куски, пока их берут: не быстрее, чем читает тот, кто пришёл. */
async function pour(response, next) {
  for (let i = 0; !response.destroyed; i++) {
    const part = await next(i);
    if (part === null) return response.end();
    if (!response.write(part)) await new Promise((resolve) => { response.once("drain", resolve); response.once("close", resolve); });
  }
}

const MEGABYTE = 1024 * 1024;
const FILLER = Buffer.alloc(64 * 1024, "X-NOTE:занято\r\n");
const SITES = {
  "/calendar.ics": (_, response) => page(response, calendar(DAYS)),
  "/big.ics": (_, response) => page(response, calendar(DAYS, "x".repeat(MEGABYTE / 3))),
  "/slow.ics": async (_, response) => { await pause(1000); page(response, calendar(DAYS)); },
  // «Переехал»: to — куда. И «переехал» по кругу без конца.
  "/moved.ics": (url, response) => response.writeHead(302, { location: url.searchParams.get("to") }).end("Moved"),
  "/circle.ics": (url, response) => response.writeHead(302, { location: `/circle.ics${url.search}` }).end("Moved"),
  "/silent.ics": () => {},
  "/endless.ics": (_, response) => { response.writeHead(200, { "content-type": "text/calendar" }).write("BEGIN:VCALENDAR\r\n"); return pour(response, () => FILLER); },
  // О размере молчит, а шлёт тридцать мегабайт.
  "/heavy.ics": (_, response) => { response.writeHead(200, { "content-type": "text/calendar" }).write("BEGIN:VCALENDAR\r\n"); return pour(response, (i) => (i < 480 ? FILLER : null)); },
  // По строчке каждые 300 мс: соединение ни на секунду не замолкает.
  "/drip.ics": (_, response) => { response.writeHead(200, { "content-type": "text/calendar" }).write("BEGIN:VCALENDAR\r\n"); return pour(response, async () => { await pause(300); return "X-NOTE:занято\r\n"; }); },
};

/** Внутренняя служба. Пароля не спрашивает: кто пришёл изнутри, тот свой. */
const VAULT = { service: "хранилище фотографий", bucket: "photos-main", key: "UCHEBNYI-KLYUCH-4417" };

const site = createServer((request, response) => {
  const url = new URL(request.url, "http://outside");
  const inside = request.socket.localAddress.replace("::ffff:", "") !== OUTSIDE;
  visits.push({ inside, path: url.pathname, n: url.searchParams.get("n"), sent: () => request.socket.bytesWritten });
  if (visits.length > 5000) visits.splice(0, 1000);
  response.on("error", () => {});
  if (inside) return response.writeHead(200, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(VAULT));
  const answer = SITES[url.pathname];
  if (!answer) return response.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("Нет такой страницы");
  return answer(url, response);
});

/**
 * Служба имён для чужих сайтов. calendar.example ведёт наружу, feed.example — внутрь: хозяин имени отвечает что хочет.
 * flip-….example в первый раз ведёт наружу, а потом внутрь.
 */
const asked = new Map();
function addressOf(name) {
  if (name === "calendar.example" || name === "rooms.example") return OUTSIDE;
  if (name === "feed.example") return insideAddress();
  if (/^flip-\w+\.example$/.test(name)) {
    asked.set(name, (asked.get(name) ?? 0) + 1);
    return asked.get(name) === 1 ? OUTSIDE : insideAddress();
  }
  return null;
}

const names = createSocket("udp4");
names.on("message", (query, { port, address }) => {
  const labels = [];
  let at = 12;
  while (query[at]) { labels.push(query.toString("latin1", at + 1, at + 1 + query[at])); at += query[at] + 1; }
  const question = query.subarray(12, at + 5);
  const isA = query.readUInt16BE(at + 1) === 1;
  const known = /^(calendar|rooms|feed|flip-\w+)\.example$/.test(labels.join(".").toLowerCase());
  const found = isA && known ? addressOf(labels.join(".").toLowerCase()) : null;
  const head = Buffer.alloc(12);
  query.copy(head, 0, 0, 2);
  head.writeUInt16BE(known ? 0x8580 : 0x8583, 2);
  head.writeUInt16BE(1, 4);
  head.writeUInt16BE(found ? 1 : 0, 6);
  // Срок ответа — ноль секунд: запоминать его нельзя.
  const answer = found ? Buffer.from([0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 0, 0, 4, ...found.split(".").map(Number)]) : Buffer.alloc(0);
  names.send(Buffer.concat([head, question, answer]), port, address);
});

export function startOutside() {
  if (!OUTSIDE) return;
  names.bind(53, OUTSIDE);
  site.listen(80);
}
