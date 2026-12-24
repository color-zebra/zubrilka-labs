// Сохранили файл — код собрался заново, и сервер перезапустился. Папку опрашиваем раз в четверть секунды: уведомления
// об изменениях из подключённой папки Windows до контейнера не доходят. Собираем каждый раз всё с нуля: lab start меняет
// сразу много файлов, а готовый наблюдатель tsc на этом сбивается и оставляет в сборке прошлые.
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import ts from "typescript";

const SRC = "/workspace/server/src";
const DIST = "/dist";
const CONFIG = "/app/tsconfig.json";

const { options } = ts.parseJsonConfigFileContent(ts.readConfigFile(CONFIG, ts.sys.readFile).config, ts.sys, "/app");
const HOST = { getCurrentDirectory: () => SRC, getCanonicalFileName: (name) => name, getNewLine: () => "\n" };

const sources = () => (existsSync(SRC) ? readdirSync(SRC).filter((name) => name.endsWith(".ts")).sort() : []);

/** Имена, время и размер файлов одной строкой. Файл мог исчезнуть прямо сейчас — тогда посмотрим ещё раз. */
function look() {
  try {
    return sources().map((name) => `${name} ${statSync(`${SRC}/${name}`).mtimeMs} ${statSync(`${SRC}/${name}`).size}`).join("\n");
  } catch {
    return null;
  }
}

/** Собирает всё и возвращает первую ошибку, из-за которой код не разобрать. */
function build() {
  let problem = null;
  for (const name of readdirSync(DIST)) if (/\.js(\.map)?$/.test(name)) rmSync(`${DIST}/${name}`);
  for (const name of sources()) {
    const { outputText, sourceMapText, diagnostics } = ts.transpileModule(readFileSync(`${SRC}/${name}`, "utf8"), {
      compilerOptions: options, fileName: name, reportDiagnostics: true,
    });
    // Замечания без файла — о настройках сборки, к коду ученика они не относятся.
    const error = diagnostics.find(({ file }) => file);
    if (error && !problem) {
      const { line } = ts.getLineAndCharacterOfPosition(error.file, error.start);
      problem = `${name}, строка ${line + 1}: ${ts.flattenDiagnosticMessageText(error.messageText, " ")}`;
    }
    const output = `${DIST}/${name.replace(/\.ts$/, ".js")}`;
    writeFileSync(output, outputText);
    writeFileSync(`${output}.map`, JSON.stringify({ ...JSON.parse(sourceMapText), sourceRoot: "", sources: [`${SRC}/${name}`] }));
  }
  return problem;
}

if (process.argv[2] === "types") {
  const program = ts.createProgram(sources().map((name) => `${SRC}/${name}`), { ...options, noEmit: true });
  const problems = ts.getPreEmitDiagnostics(program);
  if (problems.length > 0) console.log(ts.formatDiagnostics(problems, HOST));
  process.exit();
}

let types;
/** Ошибки типов сервер не останавливают, но в журнале видны. Процесс отдельный: проверке нужны сотни мегабайт, а так
 *  они сразу освобождаются. */
function reportTypes() {
  types?.kill("SIGKILL");
  types = spawn("node", [import.meta.filename, "types"], { stdio: "inherit" });
}

/** Вместо сервера, который не запустился: на любой адрес отвечает, что с кодом не так. */
let notice;
function explain(broken) {
  console.log(`Сервер не работает. ${broken}`);
  notice = createServer((_, response) => {
    response.writeHead(503, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify({ broken }));
  }).listen(3000);
}

let server;
async function stop() {
  if (server && server.exitCode === null && server.signalCode === null) {
    server.removeAllListeners("exit");
    const gone = new Promise((resolve) => server.once("exit", resolve));
    server.kill("SIGKILL");
    await gone;
  }
  if (notice) {
    notice.closeAllConnections();
    await new Promise((resolve) => notice.close(resolve));
    notice = null;
  }
}

function start() {
  server = spawn("node", ["--enable-source-maps", `${DIST}/main.js`], { stdio: "inherit" });
  server.once("exit", () => explain("Он упал, причина — в журнале: docker compose logs server. Сохраните исправленный файл, и он запустится снова."));
}

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    server?.kill("SIGKILL");
    process.exit(0);
  });
}

if (!sources().includes("main.ts")) console.log("Кода сервера пока нет. Откройте урок: docker compose run --rm lab start 2-3");
let built = "";
for (;;) {
  const seen = look();
  if (seen && seen !== built && seen.includes("main.ts")) {
    // Файлы ещё копируются — ждём, пока папка успокоится.
    await sleep(250);
    if (look() !== seen) continue;
    try {
      const problem = build();
      await stop();
      built = seen;
      if (problem) explain(`Ошибка в коде: ${problem}`);
      else start();
      reportTypes();
    } catch (error) {
      console.log(`Сборка не удалась: ${error.message}`);
      built = seen;
    }
  }
  await sleep(250);
}
