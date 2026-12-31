// Другие сайты, где хозяева сдают те же квартиры: отдают календари по https. Брони у каждой квартиры свои, случайные числа — от её номера.
// 17 августа в 18:40 «Тихий дом» переехал: старый адрес отвечает «ищите на новом», а новый называет через http, как видит себя за своим прокси.
import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";

const DAY = 86_400_000;
const MOVED = Date.parse("2032-08-17T18:40:00+03:00");
const now = () => Date.now() + Number(process.env.CLOCK_SHIFT ?? 0);
const at = (text) => Date.parse(`${text}+03:00`);
const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/** Брони одной квартиры: ночи, когда заказали и когда отменили. */
const ZINAIDA = [
  { from: "2032-08-28", to: "2032-09-02", made: at("2032-08-04T20:14:31") },
  { from: "2032-09-04", to: "2032-09-13", made: at("2032-08-10T13:26:08"), cancelled: at("2032-08-19T11:05:47") },
  { from: "2032-09-16", to: "2032-09-27", made: at("2032-08-13T17:48:55"), cancelled: at("2032-08-19T11:06:20") },
  { from: "2032-09-29", to: "2032-10-03", made: at("2032-08-20T22:37:12") },
];
function stays(id) {
  if (id === 20418) return ZINAIDA;
  const next = random(id);
  const list = [];
  for (let day = Date.parse("2032-08-01"); day < Date.parse("2032-10-20"); ) {
    day += DAY * (1 + Math.floor(next() * 9));
    const end = day + DAY * (2 + Math.floor(next() * 7));
    const made = day - DAY * (2 + next() * 45);
    list.push({ from: new Date(day).toISOString().slice(0, 10), to: new Date(end).toISOString().slice(0, 10), made, cancelled: next() < 0.18 ? made + (day - made) * next() : undefined });
    day = end;
  }
  return list;
}
const file = (host, id) => {
  const events = stays(id).filter((one) => one.made <= now() && !(one.cancelled <= now()) && Date.parse(one.to) > now());
  const line = (day) => day.replaceAll("-", "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//${host}//calendar//RU`,
    ...events.flatMap((one) => ["BEGIN:VEVENT", `UID:${id}-${line(one.from)}@${host}`, `DTSTART;VALUE=DATE:${line(one.from)}`, `DTEND;VALUE=DATE:${line(one.to)}`, "SUMMARY:Занято", "END:VEVENT"]),
    "END:VCALENDAR", ""].join("\r\n");
};

const reply = (res, status, headers, body = "") =>
  res.writeHead(status, { Date: new Date(now()).toUTCString(), ...headers, "Content-Length": Buffer.byteLength(body), Connection: "close" }).end(body);

function answer(req, res) {
  const host = req.headers.host;
  const id = Number(req.url.match(/\d+/)?.[0]);
  const move = (location) => reply(res, 301, { Location: location });
  if (host === "tihiy-dom.example" && now() >= MOVED) return move(`http://cal.tihiy-dom.example/${id}.ics`);
  if (host === "domosed.example") return move(`https://files.domosed.example/${id}.ics`);
  if (id === 50425) return reply(res, 404, {}); // хозяин снял квартиру с того сайта, а ссылку у нас оставил
  if (id === 8372) return; // этот календарь не отвечает никогда
  setTimeout(() => reply(res, 200, { "Content-Type": "text/calendar; charset=utf-8" }, file(host.replace(/^(cal|files)\./, ""), id)), 40 + (id % 160));
}
https.createServer({ key: readFileSync("/cert/key.pem"), cert: readFileSync("/cert/cert.pem") }, answer).listen(443);
http.createServer((req, res) => reply(res, 301, { Location: `https://${req.headers.host}${req.url}` })).listen(80);
console.log("ready");
