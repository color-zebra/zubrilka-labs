// «Уборка»: горничная снимает апартамент после уборки и отмечает его готовым. Код в уроках не правят, его работа — вести себя как
// обычная программа на сервере. Настройки приходят переменными среды, как правило из /etc/uborka/*.env:
//   HOST, PORT      на каком адресе и порту слушать
//   DATA            папка с данными: foto/ГГГГ-ММ/ и otmetki.log
//   LOG             файл журнала; пусто — журнала нет
//   COPY            имя копии, когда их несколько
//   FLOORS          сколько этажей в доме; без этой настройки список апартаментов не собрать
//   MAX_PHOTO_MB    предел размера снимка
// HUP — открыть журнал заново. TERM — дослужить начатое и выйти.
// USR2 — заболеть: работу сделать, а ответить ошибкой 500; ещё раз USR2 — выздороветь. Этим пользуется только проверка.
import { appendFileSync, closeSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync, writeSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

const { HOST = "0.0.0.0", PORT = "4200", DATA = "/var/uborka", LOG = "", COPY = "1", FLOORS, MAX_PHOTO_MB = "20", REPORT_SECONDS = "12" } = process.env;
const BUILD = readFileSync(new URL("BUILD", import.meta.url), "utf8").trim();
const FOTO = join(DATA, "foto");
const MARKS = join(DATA, "otmetki.log");
const MAIDS = { alina: { name: "Алина", floor: 1 }, zhanna: { name: "Жанна", floor: 2 }, rosa: { name: "Роза", floor: 3 } };
const started = new Date();
let sick = false;

let log;
function openLog() {
  if (log !== undefined) closeSync(log);
  log = LOG ? openSync(LOG, "a") : undefined;
}
function write(line) {
  if (log === undefined) return;
  // Место на диске кончилось — журнал теряет строки, а программа живёт дальше.
  try { writeSync(log, `${new Date().toISOString()} ${line}\n`); } catch {}
}

const readMarks = () => {
  try { return readFileSync(MARKS, "utf8").split("\n").filter(Boolean).map((line) => line.split(" ")); } catch { return []; }
};
function readRooms() {
  if (!FLOORS) throw new Error("не задана настройка FLOORS: неизвестно, сколько в доме этажей");
  const done = new Set(readMarks().map(([, room]) => room));
  return Array.from({ length: Number(FLOORS) }, (_, floor) => Array.from({ length: 8 }, (_, i) => `${floor + 1}${i + 1}`)).flat()
    .map((room) => ({ room, floor: Number(room[0]), ready: done.has(room) }));
}

function reply(response, status, body, headers = {}) {
  const json = typeof body !== "string" && !Buffer.isBuffer(body);
  response.writeHead(status, { "Content-Type": json ? "application/json; charset=utf-8" : "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Copy": COPY, ...headers });
  response.end(json ? `${JSON.stringify(body)}\n` : body);
}

/** Снимок пишется во временный файл и переименовывается: половины снимка в папке не бывает. */
function savePhoto(month, name, body) {
  const dir = join(FOTO, month);
  mkdirSync(dir, { recursive: true, mode: 0o750 });
  const draft = join(dir, `.${name}.part`);
  try {
    writeFileSync(draft, body, { mode: 0o640 });
    renameSync(draft, join(dir, name));
  } catch (error) {
    try { unlinkSync(draft); } catch {}
    throw error;
  }
}

function readBody(request, limit) {
  return new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    if (Number(request.headers["content-length"]) > limit) return resolve(null);
    request.on("data", (part) => {
      size += part.length;
      if (size > limit) resolve(null);
      else parts.push(part);
    });
    request.on("end", () => resolve(Buffer.concat(parts)));
    request.on("aborted", () => reject(new Error("гость прервал загрузку")));
    request.on("error", reject);
  });
}

function page() {
  const rooms = readRooms().map(({ room, ready }) => `<li>${room} — ${ready ? "убран" : "ждёт уборки"}</li>`).join("");
  return `<!doctype html><meta charset="utf-8"><title>Уборка</title><h1>Уборка</h1><p>Сборка ${BUILD}, копия ${COPY}.</p><ul>${rooms}</ul>\n`;
}

async function route(request, response) {
  const { pathname, searchParams } = new URL(request.url, "http://uborka");
  const at = `${request.method} ${pathname}`;
  if (at === "GET /health") return reply(response, 200, { build: BUILD, copy: COPY, pid: process.pid, started });
  if (at === "GET /") return reply(response, 200, page());
  if (at === "GET /rooms") return reply(response, 200, readRooms());
  if (at === "GET /my/floor") {
    const id = /(?:^|;\s*)maid=(\w+)/.exec(request.headers.cookie ?? "")?.[1];
    const maid = MAIDS[id];
    if (!maid) return reply(response, 401, { error: "Кто вы? Нужна cookie maid" });
    return reply(response, 200, { maid: maid.name, rooms: readRooms().filter(({ floor }) => floor === maid.floor) }, { "Cache-Control": "private, no-store" });
  }
  if (at === "GET /report") {
    // Отчёт собирается долго: программа и правда столько считает.
    await new Promise((resolve) => setTimeout(resolve, Number(REPORT_SECONDS) * 1000));
    return reply(response, 200, { report: "за месяц", ready: readRooms().filter(({ ready }) => ready).length, photos: readdirSync(FOTO).flatMap((month) => readdirSync(join(FOTO, month))).length });
  }
  // История ждёт ответа от программы, которой больше нет. Она не ответит никогда.
  if (/^GET \/rooms\/\d+\/history$/.test(at)) return new Promise(() => {});
  const done = /^POST \/rooms\/(\d+)\/done$/.exec(at);
  if (done) {
    appendFileSync(MARKS, `${new Date().toISOString()} ${done[1]} ${searchParams.get("id") ?? "-"} ${COPY}\n`);
    return reply(response, 201, { room: done[1], ready: true });
  }
  if (at === "POST /photos") {
    const room = searchParams.get("room") ?? "";
    const date = searchParams.get("date") ?? started.toISOString().slice(0, 10);
    const id = searchParams.get("id") ?? String(Date.now());
    if (!/^\d+$/.test(room) || !/^\d{4}-\d\d-\d\d$/.test(date) || !/^[\w-]+$/.test(id)) return reply(response, 400, { error: "Нужны room, date вида 2032-12-08 и id" });
    const body = await readBody(request, Number(MAX_PHOTO_MB) * 1024 * 1024);
    if (!body) return reply(response, 413, { error: `Снимок больше ${MAX_PHOTO_MB} МБ` }, { Connection: "close" });
    const name = `${room}-${id}.jpg`;
    savePhoto(date.slice(0, 7), name, body);
    return reply(response, 201, { photo: `/photos/${date.slice(0, 7)}/${name}`, bytes: body.length });
  }
  const photo = /^GET \/photos\/(\d{4}-\d\d)\/([\w-]+\.jpg)$/.exec(at);
  if (photo) {
    try {
      return reply(response, 200, readFileSync(join(FOTO, photo[1], photo[2])), { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=600" });
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return reply(response, 404, { error: "Такого адреса нет" });
}

const server = createServer(async (request, response) => {
  if (sick) {
    // Больная копия работу делает, а ответить по-человечески не может.
    const { writeHead } = response;
    response.writeHead = (status, headers) => writeHead.call(response, status < 400 ? 500 : status, headers);
  }
  response.on("close", () => write(`${request.method} ${request.url} ${response.writableFinished ? response.statusCode : "оборвано"} copy=${COPY}`));
  try {
    await route(request, response);
  } catch (error) {
    write(`ОШИБКА ${request.method} ${request.url}: ${error.message}`);
    console.error(`${request.method} ${request.url}: ${error.message}`);
    if (!response.headersSent) reply(response, 500, { error: "Не получилось. Причина в журнале программы." });
  }
});

process.on("SIGHUP", () => { openLog(); console.log("Журнал открыт заново"); });
process.on("SIGUSR2", () => { sick = !sick; });
process.on("SIGTERM", () => {
  console.log("Попросили остановиться: дослуживаю начатое");
  server.close(() => process.exit(0));
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 5000).unref();
});
server.on("error", (error) => {
  console.error(error.code === "EADDRINUSE" ? `Порт ${PORT} уже занят (EADDRINUSE)` : error.message);
  process.exit(1);
});
openLog();
server.listen(Number(PORT), HOST, () => {
  console.log(`«Уборка», сборка ${BUILD}, копия ${COPY}: слушаю ${HOST}:${PORT}`);
  write(`ЗАПУСК сборка ${BUILD}, копия ${COPY}`);
});
