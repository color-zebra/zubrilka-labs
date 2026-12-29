// Снимает один сценарий: поднимает «Ключ», запускает записывалку, в нужные секунды смотрит на потоки, диск и базу
// настоящими командами и забирает журналы. Запуск из папки server/investigations:
//   node capture/capture.mjs <сценарий> <куда писать>
// Убрать всё за собой: docker compose down -v
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createWriteStream, mkdirSync, writeFileSync } from "node:fs";
import { cpus, freemem } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { SCENARIOS } from "./scenarios.mjs";
import { hideOthers } from "./machine.mjs";

const [name, to] = process.argv.slice(2);
const scenario = SCENARIOS[name];
if (!scenario || !to) throw new Error(`Нужны сценарий и папка. Сценарии: ${Object.keys(SCENARIOS).join(", ")}`);
const cwd = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(to, name);
mkdirSync(out, { recursive: true });
const env = { ...process.env, COPIES: scenario.copies, OUT: out };
const copies = scenario.copies === "one" ? ["server-2"] : ["server-1", "server-2", "server-3", "server-4"];
const compose = (...args) => execFileSync("docker", ["compose", ...args], { cwd, env, encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "ignore"] });

const SESSIONS = `
SELECT pid, application_name AS app, state, wait_event_type AS wait,
       round(extract(epoch FROM now() - xact_start), 1) AS tx_sec,
       (pg_blocking_pids(pid))[1] AS blocked_by,
       left(regexp_replace(query, '\\s+', ' ', 'g'), 48) AS last_query
FROM pg_stat_activity WHERE application_name LIKE 'server-%' ORDER BY xact_start NULLS LAST, pid`;

const STATES = `
SELECT state, count(*), max(now() - state_change) AS longest
FROM pg_stat_activity WHERE application_name = 'server-2' GROUP BY state`;

/** Что и где запустить. Выводим как есть: переписывать его потом нельзя. */
const SHOTS = {
  threads: () => copies.map((copy) => [`threads-${copy}`, ["exec", "-T", copy, "sh", "-c", "top -H -b -n 2 -d 10 -w 110 -p $(pgrep -o -f 'node --max-old')"]]),
  disk: () => [["disk", ["exec", "-T", copies[0], "iostat", "-x", "-d", "-y", "10", "1", "sdd"]]],
  states: () => [["states", ["exec", "-T", "postgres", "psql", "-U", "postgres", "klyuch", "-P", "pager=off", "-c", STATES]]],
  sessions: () => [["sessions", ["exec", "-T", "postgres", "psql", "-U", "postgres", "klyuch", "-P", "pager=off", "-c", SESSIONS]]],
};

/** Чем занята машина: рядом может работать что-то ещё, и тогда числа шумят. Чужие контейнеры — одной строкой, без имён. */
function machine() {
  const others = spawnSync("docker", ["stats", "--no-stream", "--format", "{{.Name}} {{.CPUPerc}} {{.MemUsage}}"], { encoding: "utf8" }).stdout;
  return `${new Date().toISOString()} потоков ${cpus().length}, свободно памяти ${(freemem() / 1e9).toFixed(1)} ГБ\n${hideOthers(others)}`;
}

compose("rm", "-sf", "proxy", "server-1", "server-2", "server-3", "server-4", "neighbors");
writeFileSync(join(out, "machine.txt"), machine());
compose("up", "-d", "--wait", "postgres");
compose("exec", "-T", "postgres", "psql", "-U", "postgres", "klyuch", "-c", "UPDATE payouts SET status = 'new', paid_at = NULL WHERE status <> 'new'");
// Нагрузка в каждом прогоне одна и та же: без этого вторые брони попали бы на занятые даты.
compose("exec", "-T", "postgres", "psql", "-U", "postgres", "klyuch", "-c", "DELETE FROM bookings WHERE id > 1500000");
compose("up", "-d", "neighbors", ...copies);
const isReady = (copy) => spawnSync("docker", ["compose", "logs", copy], { cwd, env, encoding: "utf8" }).stdout.includes("[main]");
for (let n = 0; !copies.every(isReady); n += 1) {
  if (n > 60) throw new Error("Сервер не запустился: docker compose logs");
  await new Promise((done) => setTimeout(done, 500));
}
compose("up", "-d", "--no-deps", "proxy");

const recorder = spawn("docker", ["compose", "run", "--rm", "-T", "recorder", "node", "/inv/capture/record.mjs", name], { cwd, env, stdio: ["ignore", "pipe", "inherit"] });
for await (const line of createInterface({ input: recorder.stdout })) {
  console.log(line);
  const start = Number(/^START (\d+)/.exec(line)?.[1]);
  if (!start) continue;
  writeFileSync(join(out, "start.txt"), String(start));
  for (const [second, what] of scenario.shots) {
    for (const [file, args] of SHOTS[what]?.() ?? []) {
      setTimeout(() => {
        const shot = spawn("docker", ["compose", ...args], { cwd, env, stdio: ["ignore", "pipe", "inherit"] });
        shot.stdout.pipe(createWriteStream(join(out, `${file}-${second}.txt`)));
      }, start + second * 1000 - Date.now());
    }
  }
}
for (const service of [...copies, "proxy", "neighbors"]) writeFileSync(join(out, `${service}.log`), compose("logs", "--no-color", "--no-log-prefix", service));
writeFileSync(join(out, "machine-after.txt"), machine());
console.log(`Готово: ${out}`);
