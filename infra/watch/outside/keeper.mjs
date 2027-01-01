// Сторож программы: держит её запущенной и перезапускает, когда сохранили файл. Запуск: node keeper.mjs <программа>.
// Папку опрашивает сам: уведомления о правках из папки Windows в контейнер не доходят.
//
// Снаружи программу видят через сторожа: он слушает порт 8080 и передаёт запросы ей. Порт 9999 — дверь для проверок лаборатории:
// остановить программу, запустить, заставить её отвечать ошибкой или с задержкой.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { CODE, FOLDER, print, stamp, TRACES } from "./files.mjs";
import { ship } from "./ship.mjs";

const name = process.argv[2];
const INSIDE = 8081;
const { command, fits, main } = {
  base: { command: ["bash", "/usr/lib/lab/outside/base.sh"] },
  jaeger: { command: ["jaeger", "--config", "traces.yaml", "--set=extensions.jaeger_query.enable_tracing=false"], fits: TRACES, main: "traces.yaml" },
}[name] ?? { command: ["node", `${name}.mjs`], fits: CODE, main: `${name}.mjs` };

let child = null;
let wanted = true;
let loaded = ""; // отпечаток файлов, с которыми запущена программа
let seen = ""; // и время, когда их сохраняли
let said = "";
let lastWords = ""; // что сказала программа, когда упала в прошлый раз
let restarts = 0;
let falls = 0; // сколько раз подряд программа упала сразу после запуска
let timer;
let faults = [];

function up() {
  clearTimeout(timer);
  if (child || !wanted) return;
  seen = fits ? stamp(fits) : "";
  loaded = "";
  if (main && !existsSync(`${FOLDER}/${main}`)) return;
  loaded = fits ? print(fits) : "";
  said = "";
  const began = Date.now();
  const me = spawn(command[0], command.slice(1), { cwd: main ? FOLDER : "/", env: { ...process.env, PROGRAM: name, PORT: String(INSIDE) } });
  child = me;
  me.stdout.on("data", (chunk) => { process.stdout.write(chunk); ship(name, chunk, "info"); });
  me.stderr.on("data", (chunk) => {
    process.stderr.write(chunk);
    said = (said + chunk).slice(-4000);
    // Postgres весь свой журнал пишет в поток ошибок.
    ship(name, chunk, name === "base" ? "info" : "error");
  });
  me.on("error", (error) => { said = error.message; });
  me.on("close", () => {
    if (child !== me) return;
    child = null;
    restarts += 1;
    lastWords = said;
    falls = Date.now() - began < 2000 ? falls + 1 : 0;
    timer = setTimeout(up, Math.min(500 * 2 ** falls, 5000));
  });
}
function down(signal = "SIGTERM") {
  clearTimeout(timer);
  const old = child;
  child = null;
  if (!old || old.exitCode !== null) return Promise.resolve();
  return new Promise((done) => {
    // Jaeger при остановке ждёт, пока закроют все соединения. Базе нужно дописать своё, остальным ждать нечего.
    const hurry = setTimeout(() => old.kill(name === "base" ? "SIGQUIT" : "SIGKILL"), name === "base" ? 10_000 : 1000);
    old.on("close", () => { clearTimeout(hurry); done(); });
    old.kill(signal);
  });
}

up();
let changing = false;
setInterval(async () => {
  if (!fits || changing) return;
  const now = stamp(fits);
  if (now === seen || now === "") return;
  changing = true;
  await down();
  falls = 0;
  up();
  changing = false;
}, 300);

const open = (port) => new Promise((done) => {
  const socket = net.connect(port, "127.0.0.1", () => { socket.destroy(); done(true); });
  socket.on("error", () => done(false));
});
const readBody = async (request) => { let text = ""; for await (const chunk of request) text += chunk; return text; };

// Дверь. Гостю и дежурному она не нужна.
const PORTS = { base: 5432, jaeger: 16686 }; // сторож для них не посредник
http.createServer(async (request, response) => {
  const say = (body) => { response.setHeader("content-type", "application/json"); response.end(JSON.stringify(body)); };
  const body = await readBody(request);
  if (request.url === "/stop") { wanted = false; await down(name === "base" ? "SIGINT" : "SIGTERM"); return say({}); }
  if (request.url === "/kill") { wanted = false; await down("SIGQUIT"); return say({}); } // внезапно, как при сбое питания
  if (request.url === "/start") { wanted = true; up(); return say({}); }
  if (request.url === "/faults") { faults = JSON.parse(body); return say({}); }
  // Файл сохранили ещё раз, пока программа запускалась: сейчас её перезапустят, и готовой она не считается.
  const settled = !fits || stamp(fits) === seen;
  say({ wanted, ready: child !== null && settled && (await open(PORTS[name] ?? INSIDE)), loaded, restarts, falls, said: said || lastWords, lastWords });
}).listen(9999);

// Вход: всё, что приходит программе, идёт через него.
if (!PORTS[name]) {
  const agent = new http.Agent({ keepAlive: false });
  http.createServer(async (request, response) => {
    const fault = faults.find(({ path }) => request.url.startsWith(path));
    if (fault?.delay) await new Promise((done) => setTimeout(done, fault.delay));
    if (fault?.status) { response.statusCode = fault.status; response.end(JSON.stringify({ error: `${name}: не получилось` })); return; }
    const inner = http.request({ port: INSIDE, host: "127.0.0.1", path: request.url, method: request.method, headers: request.headers, agent }, (answer) => {
      response.writeHead(answer.statusCode, answer.headers);
      answer.pipe(response);
    });
    inner.on("error", () => { if (!response.headersSent) response.writeHead(502); response.end(JSON.stringify({ error: `${name} не отвечает` })); });
    request.pipe(inner);
  }).listen(8080);
}

process.on("SIGTERM", async () => { wanted = false; await down(name === "base" ? "SIGINT" : "SIGTERM"); process.exit(0); });
