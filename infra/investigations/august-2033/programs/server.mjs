// Сервер сайта. За датами ходит к «Календарю» и держит с ним двенадцать соединений, новых сверх них не открывает.
import http from "node:http";
import { COPY, database, say, serve } from "./common.mjs";

const LINKS = 12;
// В чужих мирах соединение открывают на каждый запрос: верная причина там выключена.
const agent = new http.Agent({ keepAlive: (process.env.WORLD ?? "real") === "real", maxSockets: LINKS });
const db = database(10);
const line = [];
let busy = 0;
const opened = new Set();

/** Место для запроса к «Календарю». Не дождался за четыре секунды — гость увидит страницу без дат. */
const takeLink = () => new Promise((resolve, reject) => {
  if (busy < LINKS) { busy += 1; return resolve(); }
  const wait = { resolve, timer: setTimeout(() => { line.splice(line.indexOf(wait), 1); reject(new Error("calendar: не дождался очереди за 4000 мс")); }, 4000) };
  line.push(wait);
});
const giveLink = () => { const next = line.shift(); if (next) { clearTimeout(next.timer); next.resolve(); } else busy -= 1; };

const askCalendar = (path) => new Promise((resolve, reject) => {
  const request = http.get({ host: "calendar", path, agent }, (response) => {
    response.resume().on("end", () => resolve({ status: response.statusCode, copy: response.headers["x-copy"] }));
  });
  request.on("socket", (socket) => { if (!opened.has(socket)) { opened.add(socket); socket.on("close", () => opened.delete(socket)); } });
  request.on("error", reject);
});

const server = serve({
  async handle(request, response, url) {
    if (url.pathname === "/metrics") return response.end(JSON.stringify({ copy: COPY, links: opened.size, line: line.length }));
    const from = performance.now();
    let status = 200;
    let copy = "-";
    try {
      await db.query("SELECT count(*) FROM bookings WHERE flat_id = $1", [Number(url.searchParams.get("flat"))]);
      await takeLink();
      try { ({ status, copy } = await askCalendar(url.pathname + url.search)); } finally { giveLink(); }
    } catch (error) {
      status = 504;
      say(`WARN  GET ${url.pathname}${url.search} 504 ${Math.round(performance.now() - from)}ms ${error.message}`);
    }
    response.writeHead(status, { "x-copy": copy }).end();
  },
});
process.on("SIGTERM", () => { say("получен SIGTERM, выхожу"); server.close(() => process.exit(0)); server.closeIdleConnections(); });
say("старт");
