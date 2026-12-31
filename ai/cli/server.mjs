// Запускает код ученика отдельным процессом: своя временная папка, свой порт, поддельная модель. Его собственный сервер и база ни при чём.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { writeFiles } from "./code.mjs";
import { startFake } from "./fake.mjs";
import { limit, Stop, until } from "./world.mjs";

// Порты раздаём сами, подряд: у контейнера своя сеть, и занять их больше некому. Спрашивать свободный у системы нельзя:
// два мира, которые открываются разом, могут получить один и тот же и поговорить с чужим сервером.
let nextPort = 20_000;

/** Последнее, что сервер сказал перед падением: место в коде и сама ошибка, без внутренностей Node. */
function explain(output, dir) {
  const lines = output.replaceAll(`file://${dir}/`, "").replaceAll(`${dir}/`, "").split("\n").filter((line) => line.trim());
  const error = lines.find((line) => /^\w*(Error|Exception)\b/.test(line.trim())) ?? lines[0] ?? "причина неизвестна";
  const place = lines.map((line) => /(src\/[\w-]+\.ts:\d+)/.exec(line)?.[1]).find(Boolean);
  return place ? `${error.trim()} (${place})` : error.trim();
}

/** Ответ сервера: { status, body, ms }. status 0 — ответа не дождались. */
export async function ask(url, method, path, { body, timeout = 5000, headers = {} } = {}) {
  const began = Date.now();
  try {
    const response = await fetch(url + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(limit(timeout)) });
    const text = await response.text();
    let parsed = text;
    try {
      parsed = JSON.parse(text);
    } catch {}
    return { status: response.status, body: parsed, ms: Date.now() - began };
  } catch {
    return { status: 0, body: null, ms: Date.now() - began };
  }
}

/** Мир одного задания: код в папке, поддельная модель и сервер, который можно остановить и поднять снова. */
export async function makeWorld(files, env = {}) {
  const dir = mkdtempSync("/tmp/klyuch-");
  writeFiles(dir, files);
  const fake = await startFake();
  const port = nextPort++;
  const serverEnv = { PATH: process.env.PATH, PORT: port, DATA_DIR: `${dir}/data`, SERVER_DIR: dir, MODEL_URL: fake.url, ...env };
  const world = {
    dir, fake, url: `http://127.0.0.1:${port}`, output: "", child: null,
    /** Модуль ученика: функции, которые проще вызвать напрямую, чем через сервер. */
    module: (name) => import(`${dir}/src/${name}`).catch((error) => {
      throw new Stop(`Код не запускается: ${explain(error.stack ?? String(error), dir)}`);
    }),
    /**
     * Кусок кода рядом с модулями ученика, в отдельном процессе и с базой этого мира. module здесь нельзя: база открылась бы общая на все проверки.
     * Код возвращает значение через return, import в нём динамический: await load("proposals.ts").
     */
    run(code) {
      const { stdout, stderr } = spawnSync("node", ["--input-type=module", "-e", `const load = (name) => import("${dir}/src/" + name);\nconst result = await (async () => {${code}})();\nconsole.log("\\nИтог:" + JSON.stringify(result ?? null));`], { env: serverEnv, encoding: "utf8", timeout: 15_000 });
      const found = /^Итог:(.*)$/m.exec(stdout);
      if (!found) throw new Stop(`Код не запускается: ${explain(stderr, dir)}`);
      return JSON.parse(found[1]);
    },
    write: (changes) => writeFiles(dir, changes),
    remove: (name) => rmSync(`${dir}/${name}`),
    get: (path, options) => ask(`http://127.0.0.1:${port}`, "GET", path, options),
    post: (path, body, options) => ask(`http://127.0.0.1:${port}`, "POST", path, { ...options, body: body ?? {} }),
    async start(more = {}) {
      world.output = "";
      const child = spawn("node", [`${dir}/src/main.ts`], {
        env: { ...serverEnv, ...more },
      });
      world.child = child;
      child.gone = false;
      for (const stream of [child.stdout, child.stderr]) stream.on("data", (text) => (world.output += text));
      child.on("exit", () => (child.gone = true));
      const ready = await until(async () => child.gone || (await world.get("/health", { timeout: 500 })).status === 200, limit(15_000));
      if (child.gone) throw new Stop(`Сервер не запускается: ${explain(world.output, dir)}`);
      if (!ready) throw new Stop("Сервер запустился, но за 15 секунд так и не ответил на /health.");
    },
    async stop(signal = "SIGKILL") {
      const { child } = world;
      if (!child || child.gone) return;
      child.stopped = true;
      child.kill(signal);
      await until(() => child.gone, 5000);
    },
    async close() {
      await world.stop();
      fake.close();
      rmSync(dir, { recursive: true, force: true });
    },
    fell: () => world.child?.gone && !world.child.stopped && `Во время проверки сервер упал: ${explain(world.output, dir)}`,
  };
  return world;
}
