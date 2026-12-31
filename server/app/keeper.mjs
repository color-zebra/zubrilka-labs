// Надзиратель: собирает код ученика, запускает сервер и следит за ним. В жизни это делают Docker и Kubernetes.
// Сервер — отдельный процесс, поэтому сигнал до него доходит, а код выхода и время остановки видны.
// Команды принимает на порту 3001, он открыт только соседним контейнерам.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, readlinkSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { constants } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { fingerprint } from "./sources.mjs";

const SRC = "/workspace/server/src";
const PHOTOS = "/photos";
const STOP_LIMIT = 10_000;
/** Служебные строки отладчика: журнал ученика и без них понятен. */
const NOISE = /^(Debugger (listening|attached|ending)|For help, see:|Waiting for the debugger)/;

/** Сколько исполнителей держать. Они есть только в уроках 3-*: там у кода второй вход, worker.ts. */
let wanted = 1;
const workers = new Map();

const state = { status: "empty", hash: "", problem: null, checkingTypes: false, starts: 0 };
const journal = [];
function say(line) {
  console.log(line);
  journal.push(line);
}

const read = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
};
/** Сколько процессов ядро убило из-за нехватки памяти. Два пути — две версии cgroup. */
const killedByMemory = () =>
  Number((read("/sys/fs/cgroup/memory.events") + read("/sys/fs/cgroup/memory/memory.oom_control")).match(/oom_kill (\d+)/)?.[1] ?? 0);

/** Как считает Docker: сигнал — это код 128 плюс его номер. */
const codeOf = (code, signal) => code ?? 128 + constants.signals[signal];

let server = null;
let notice = null;

/** Вместо сервера, который не запустился: на любой адрес отвечает, что с кодом не так. */
function explain(problem) {
  state.status = "broken";
  state.problem = problem;
  say(`Сервер не работает. ${problem}`);
  notice = createServer((_, response) => {
    response.writeHead(503, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify({ broken: problem }));
  }).listen(3000);
}

async function closeNotice() {
  if (!notice) return;
  notice.closeAllConnections();
  await new Promise((resolve) => notice.close(resolve));
  notice = null;
}

function pass(stream) {
  let rest = "";
  stream.setEncoding("utf8");
  stream.on("data", (text) => {
    const lines = (rest + text).split("\n");
    rest = lines.pop();
    for (const line of lines) {
      if (NOISE.test(line)) continue;
      if (/готов: http/.test(line)) state.status = "running";
      say(line);
    }
  });
}

function start() {
  const memoryDeaths = killedByMemory();
  const born = Date.now();
  state.status = "starting";
  state.problem = null;
  state.starts += 1;
  const child = spawn("node", ["--inspect=0.0.0.0:9229", "--enable-source-maps", "/dist/main.js"], { stdio: ["ignore", "pipe", "pipe"] });
  server = child;
  pass(child.stdout);
  pass(child.stderr);
  child.once("close", async (code, signal) => {
    if (server !== child) return;
    server = null;
    state.status = "stopped";
    if (child.expected) return;
    const exit = codeOf(code, signal);
    const why = killedByMemory() > memoryDeaths ? ": процесс убила система, памяти контейнеру не хватило" : "";
    say(`СЕРВЕР УПАЛ. Код выхода ${exit}${why}. Работал ${Math.round((Date.now() - born) / 1000)} с.`);
    if (Date.now() - born < 2000) return explain("Он падает сразу после запуска, причина — в журнале: docker compose logs server.");
    await sleep(1000);
    if (server || state.status !== "stopped" || child.replaced) return;
    say("Запускаю сервер снова.");
    start();
  });
}

/** Останавливает сервер сигналом и рассказывает, как он ушёл. */
async function stop(signal) {
  const child = server;
  if (!child) return null;
  child.expected = true;
  const began = performance.now();
  const gone = new Promise((resolve) => child.once("close", (code, by) => resolve({ code: codeOf(code, by), ms: Math.round(performance.now() - began) })));
  child.kill(signal);
  let killed = false;
  const timer = setTimeout(() => {
    killed = true;
    child.kill("SIGKILL");
  }, STOP_LIMIT);
  const result = await gone;
  clearTimeout(timer);
  return { ...result, killed };
}

/**
 * Исполнители — отдельные процессы в том же контейнере. Проверка убивает их, замораживает и просит остановиться.
 * Убитый по команде не возвращается, пока его не попросят. Упавший сам встаёт через секунду, как и сервер.
 */
function startWorker(n) {
  const born = Date.now();
  const child = spawn("node", ["--enable-source-maps", "/dist/worker.js"], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, WORKER: String(n) } });
  const worker = { child, state: "starting" };
  workers.set(n, worker);
  for (const stream of [child.stdout, child.stderr]) {
    let rest = "";
    stream.setEncoding("utf8");
    stream.on("data", (text) => {
      const lines = (rest + text).split("\n");
      rest = lines.pop();
      for (const line of lines) {
        if (/^Исполнитель готов/.test(line)) worker.state = "running";
        say(`исполнитель ${n} | ${line}`);
      }
    });
  }
  child.once("close", async (code, signal) => {
    worker.state = "gone";
    if (worker.expected) return;
    const exit = codeOf(code, signal);
    say(`ИСПОЛНИТЕЛЬ ${n} УПАЛ. Код выхода ${exit}. Работал ${Math.round((Date.now() - born) / 1000)} с.`);
    if (Date.now() - born < 2000) return say("Он падает сразу после запуска, причина — строками выше.");
    await sleep(1000);
    if (workers.get(n) === worker) startWorker(n);
  });
}

async function killWorker(n) {
  const worker = workers.get(n);
  if (!worker || worker.state === "gone") return;
  worker.expected = true;
  const gone = new Promise((resolve) => worker.child.once("close", resolve));
  worker.child.kill("SIGKILL");
  await gone;
}

async function killWorkers() {
  await Promise.all([...workers.keys()].map(killWorker));
  workers.clear();
}

/** Лишних убивает, недостающих запускает: номера всегда с первого. */
async function alignWorkers() {
  if (!existsSync("/dist/worker.js")) return killWorkers();
  for (const n of [...workers.keys()].filter((n) => n > wanted)) {
    await killWorker(n);
    workers.delete(n);
  }
  for (let n = 1; n <= wanted; n += 1) if (!workers.has(n) || workers.get(n).state === "gone") startWorker(n);
}

/** Просит исполнителя остановиться и рассказывает, как он ушёл. */
async function stopWorker(n) {
  const worker = workers.get(n);
  if (!worker || worker.state === "gone") return null;
  worker.expected = true;
  const began = performance.now();
  const gone = new Promise((resolve) => worker.child.once("close", (code, by) => resolve({ code: codeOf(code, by), ms: Math.round(performance.now() - began) })));
  worker.child.kill("SIGTERM");
  let killed = false;
  const timer = setTimeout(() => {
    killed = true;
    worker.child.kill("SIGKILL");
  }, STOP_LIMIT);
  const result = await gone;
  clearTimeout(timer);
  return { ...result, killed };
}

/** Замороженный процесс жив, но не выполняет ни строки: так выглядит долгая пауза из-за памяти или уснувшая машина. */
function freeze(n, signal, name) {
  const worker = workers.get(n);
  if (!worker || worker.state === "gone") return null;
  worker.child.kill(signal);
  worker.state = name;
  return { ok: true };
}

const showWorkers = () => [...workers].map(([n, { child, state }]) => ({ n, pid: child.pid, state }));

let typesProcess = null;
/** Ошибки типов сервер не останавливают, но в журнале видны. */
function reportTypes() {
  typesProcess?.kill("SIGKILL");
  state.checkingTypes = true;
  const child = spawn("node", ["/app/build.mjs", "types"], { stdio: ["ignore", "pipe", "inherit"] });
  typesProcess = child;
  let text = "";
  child.stdout.on("data", (chunk) => (text += chunk));
  child.once("close", () => {
    if (typesProcess !== child) return;
    state.checkingTypes = false;
    if (text.trim()) say(`Замечания по типам (сервер работает и с ними):\n${text.trim()}`);
  });
}

function build() {
  return new Promise((resolve) => {
    const child = spawn("node", ["/app/build.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
    let text = "";
    child.stdout.on("data", (chunk) => (text += chunk));
    child.once("close", (code) => resolve(text.trim() || (code ? "сборка не удалась" : null)));
  });
}

/** Работа с сервером идёт по одной: сборка, перезапуск и остановка не должны перебивать друг друга. */
let queue = Promise.resolve();
const inTurn = (work) => (queue = queue.then(work, work));

async function rebuild(hash) {
  state.status = "building";
  const problem = await build();
  await killWorkers();
  await stop("SIGKILL");
  await closeNotice();
  state.hash = hash;
  if (problem) explain(`Ошибка в коде: ${problem}`);
  else {
    start();
    await alignWorkers();
  }
  reportTypes();
}

async function restart() {
  if (state.status === "broken" && state.problem?.startsWith("Ошибка в коде")) return;
  if (!state.hash) return;
  await killWorkers();
  await stop("SIGKILL");
  await closeNotice();
  start();
  await alignWorkers();
}

/** Только сервер, исполнители работают дальше. */
async function restartServer() {
  await stop("SIGKILL");
  start();
}

/** Всё убито и молчит: база сейчас сменится, и прошлая попытка не должна дотянуться до новой. */
async function quiet() {
  await killWorkers();
  await stop("SIGKILL");
}

/** Фотографии квартир: сколько мегабайт — то и важно, а что на них, никто не увидит. */
function putPhotos() {
  for (const name of readdirSync(PHOTOS)) if (!/^[1-3]\.jpg$/.test(name)) spawn("rm", ["-rf", `${PHOTOS}/${name}`]);
  for (const id of [1, 2, 3]) if (!existsSync(`${PHOTOS}/${id}.jpg`) || statSync(`${PHOTOS}/${id}.jpg`).size !== 8e6) writeFileSync(`${PHOTOS}/${id}.jpg`, randomBytes(8e6));
}

function openPhotos() {
  if (!server) return [];
  const dir = `/proc/${server.pid}/fd`;
  return readdirSync(dir).flatMap((fd) => {
    try {
      const target = readlinkSync(`${dir}/${fd}`);
      return target.startsWith(PHOTOS) ? [target] : [];
    } catch {
      return [];
    }
  });
}

/** Память процесса: сейчас и самая большая с запуска, в мегабайтах. */
function memory() {
  const status = server ? read(`/proc/${server.pid}/status`) : "";
  const get = (name) => Math.round(Number(status.match(new RegExp(`${name}:\\s+(\\d+)`))?.[1] ?? 0) / 1024);
  return { rss: get("VmRSS"), peak: get("VmHWM") };
}

const ACTIONS = {
  "GET /state": () => ({ ...state, journal: journal.length }),
  "GET /journal": (query) => journal.slice(Number(query.get("from") ?? 0)),
  "GET /memory": memory,
  "GET /photos": () => ({ open: openPhotos(), names: readdirSync(PHOTOS) }),
  "GET /map": (query) => JSON.parse(read(`/dist/${query.get("file")}.map`) || "null"),
  "POST /photos": putPhotos,
  "GET /workers": showWorkers,
  "POST /workers": (query) => inTurn(async () => {
    wanted = Number(query.get("count"));
    if (server) await alignWorkers();
    return showWorkers();
  }),
  "POST /workers/kill": (query) => inTurn(async () => (await killWorker(Number(query.get("n"))), showWorkers())),
  "POST /workers/stop": (query) => stopWorker(Number(query.get("n"))),
  "POST /workers/freeze": (query) => freeze(Number(query.get("n")), "SIGSTOP", "frozen"),
  "POST /workers/wake": (query) => freeze(Number(query.get("n")), "SIGCONT", "running"),
  "POST /quiet": () => inTurn(async () => (await quiet(), { ok: true })),
  "POST /restart-server": () => inTurn(restartServer),
  "POST /restart": () => inTurn(restart),
  "POST /stop": () => inTurn(() => stop("SIGTERM")),
};

createServer(async (request, response) => {
  const url = new URL(request.url, "http://keeper");
  const action = ACTIONS[`${request.method} ${url.pathname}`];
  const result = action ? await action(url.searchParams) : { error: "такой команды нет" };
  response.writeHead(action ? 200 : 404, { "content-type": "application/json" }).end(JSON.stringify(result ?? null));
}).listen(3001);

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    server?.kill("SIGKILL");
    for (const { child } of workers.values()) child.kill("SIGKILL");
    process.exit(0);
  });
}

putPhotos();
if (!fingerprint(SRC)) console.log("Кода сервера пока нет. Откройте урок: docker compose run --rm lab start 1-1");

// Папку опрашиваем раз в четверть секунды: уведомления об изменениях из подключённой папки Windows до контейнера не доходят.
for (;;) {
  const seen = fingerprint(SRC);
  if (seen && seen !== state.hash) {
    // Файлы ещё копируются — ждём, пока папка успокоится.
    await sleep(250);
    if (fingerprint(SRC) !== seen) continue;
    await inTurn(() => rebuild(seen));
  }
  await sleep(250);
}
