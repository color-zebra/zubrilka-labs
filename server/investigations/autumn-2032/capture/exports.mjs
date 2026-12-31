// Съёмка дела on-and-off.
//   node capture/exports.mjs today|yesterday|smoke <куда писать> [мир]     запуск из папки autumn-2032
// today — 21 декабря с 10:20, программа «Гавани» работает; yesterday — тот же час накануне, без неё.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RUNS = {
  today: { from: "2032-12-21T10:20:00+03:00", seconds: 3600, seed: 1221, program: 1 },
  yesterday: { from: "2032-12-20T10:20:00+03:00", seconds: 1800, seed: 1220, program: 0 },
  // Один месяц, как программа делала раньше: сколько он собирается в одиночку.
  month: { from: "2032-12-13T02:10:00+03:00", seconds: 20, seed: 3, program: 2 },
  smoke: { from: "2032-12-21T10:20:00+03:00", seconds: 45, seed: 1, program: 1 },
};
const [name, to, world = "real"] = process.argv.slice(2);
const run = RUNS[name];
if (!run || !to) throw new Error(`Нужны прогон и папка. Прогоны: ${Object.keys(RUNS).join(", ")}`);
const cwd = join(dirname(fileURLToPath(import.meta.url)), "../exports");
const out = resolve(to, `${world === "real" ? "" : `${world}-`}exports-${name}`);
mkdirSync(out, { recursive: true });
const project = process.env.COMPOSE_PROJECT_NAME ?? "zubrilka-s20c-d";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const env = { ...process.env, COMPOSE_PROJECT_NAME: project, OUT: out, WORLD: world, CLOCK: "+0s" };
const compose = (...args) => execFileSync("docker", ["compose", ...args], { cwd, env, encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "ignore"] });
const save = (file, text) => writeFileSync(join(out, file), text);
const COPIES = ["app-1", "app-2", "app-3", "app-4", "app-5"];

compose("down", "-v");
compose("up", "-d", "--wait", "postgres");
const start = Date.now() + 12_000;
env.CLOCK = `+${Math.round((Date.parse(run.from) - start) / 1000)}s`;
compose("up", "-d", "--no-recreate", ...COPIES, "door-1", "door-2", "balance", "people");
if (Date.now() > start - 1000) throw new Error("Не успели подготовиться");
await wait(start - Date.now());
console.log(`Запись ${name}, ${run.seconds} с, часы ${env.CLOCK}`);

const usage = createLines("usage.jsonl");
const base = createLines("base.jsonl");
function createLines(file) {
  const lines = [];
  return { add: (line) => lines.push(line), save: () => save(file, `${lines.join("\n")}\n`) };
}
/** Чем занята база: сколько запросов идёт сейчас, самый долгий из них и что это за запросы. */
const BUSY = `SELECT json_build_object('running', count(*) FILTER (WHERE state = 'active'), 'open', count(*), 'waiting', count(*) FILTER (WHERE state = 'active' AND wait_event_type = 'Lock'),
  'longest_ms', coalesce(round(max(extract(epoch FROM clock_timestamp() - query_start) * 1000) FILTER (WHERE state = 'active'), 1), 0)) FROM pg_stat_activity WHERE datname = 'klyuch' AND pid <> pg_backend_pid()`;
const every = (ms, work) => setInterval(work, ms);
const second = () => Math.round((Date.now() - start) / 1000);
const timers = [
  every(10_000, () => {
    const at = second();
    const { stdout } = spawnSync("docker", ["stats", "--no-stream", "--format", "{{.Name}};{{.CPUPerc}};{{.MemUsage}}", ...[...COPIES, "postgres"].map((one) => `${project}-${one}-1`)], { encoding: "utf8" });
    usage.add(JSON.stringify({ second: at, rows: stdout.trim().split("\n").map((row) => row.replace(`${project}-`, "")) }));
    base.add(JSON.stringify({ second: at, ...JSON.parse(compose("exec", "-T", "postgres", "psql", "-XAt", "-U", "postgres", "klyuch", "-c", BUSY)) }));
  }),
];
await new Promise((done, fail) => spawn("docker", ["compose", "exec", "-T", "people", "node", "/stand/people.mjs", String(run.seconds), String(run.seed), String(run.program)], { cwd, env: { ...env, MSYS_NO_PATHCONV: "1" }, stdio: "inherit" }).on("exit", (code) => (code ? fail(new Error(`Гости: код ${code}`)) : done())));
for (const timer of timers) clearInterval(timer);
usage.save();
base.save();
for (const copy of COPIES) save(`${copy}.log`, compose("logs", "--no-color", "--no-log-prefix", copy));
for (const door of ["door-1", "door-2"]) for (const file of ["access", "error"]) save(`${door}-${file}.log`, execFileSync("docker", ["compose", "exec", "-T", door, "cat", `/var/log/nginx/${file}.log`], { cwd, env, encoding: "utf8", maxBuffer: 1 << 30 }));
save("copies.txt", COPIES.map((copy) => execFileSync("docker", ["inspect", "--format", `${copy} restarts={{.RestartCount}} oom={{.State.OOMKilled}} status={{.State.Status}}`, `${project}-${copy}-1`], { encoding: "utf8" })).join(""));
compose("down", "-v");
console.log(`Готово: ${out}`);
