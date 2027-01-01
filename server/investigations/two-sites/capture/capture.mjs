// Снимает один сценарий: поднимает базу и четыре копии, выкатывает на них свежий выпуск, запускает записывалку и забирает журналы.
//   node capture/capture.mjs <сценарий> <куда писать>      запуск из папки two-sites
// Убрать всё за собой: docker compose down -v
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { cpus, freemem } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { ask, rollout } from "./rollout.mjs";
import { SCENARIOS } from "./scenarios.mjs";

const [name, to] = process.argv.slice(2);
const scenario = SCENARIOS[name];
if (!scenario || !to) throw new Error(`Нужны сценарий и папка. Сценарии: ${Object.keys(SCENARIOS).join(", ")}`);
const cwd = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(to, name);
mkdirSync(out, { recursive: true });
const copies = ["server-1", "server-2", "server-3", "server-4"];

// Образ у всех копий один — собираем его заранее и один раз. Иначе на машине без образа четыре копии собирали бы его
// одновременно, и съёмка падала бы: «image already exists». Сборка идёт до отсчёта: в срок подготовки она не укладывается.
execFileSync("docker", ["compose", "build", "server-1"], { cwd, stdio: "inherit" });

/** От запуска до начала записи: поднять копии, выкатить выпуск, прогреть. */
const PREPARE = 75_000;
const start = Date.now() + PREPARE;
const clock = Date.parse(scenario.from) - start;
const around = (env) => ({ ...process.env, CLOCK_SHIFT: String(clock), OUT: out, ...env });
const compose = (env, ...args) =>
  execFileSync("docker", ["compose", ...args], { cwd, env: around(env), encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "ignore"] });
const save = (file, text) => writeFileSync(join(out, file), text);

/** Чем занята машина. Чужие контейнеры — одним числом, без имён. */
function machine() {
  const rows = execFileSync("docker", ["stats", "--no-stream", "--format", "{{.Name}} {{.CPUPerc}}"], { encoding: "utf8" }).trim().split("\n");
  const others = rows.filter((row) => !row.startsWith(process.env.COMPOSE_PROJECT_NAME ?? "zubrilka-s12c"));
  const cpu = others.reduce((sum, row) => sum + Number.parseFloat(row.split(" ")[1]), 0);
  return `${new Date().toISOString()} потоков ${cpus().length}, свободно памяти ${(freemem() / 1e9).toFixed(1)} ГБ; прочие контейнеры: ${others.length}, процессор ${cpu.toFixed(0)} % одного ядра\n`;
}

compose({}, "down", "-v");
save("machine.txt", machine());
compose({}, "up", "-d", "--wait", "postgres");
const release = scenario.release ?? 2108;
const psql = (user, input) => execFileSync("docker", ["compose", "exec", "-T", "postgres", "psql", "-aX", "-U", user, "klyuch"], { cwd, input, encoding: "utf8" });
if (scenario.shared) psql("postgres", "UPDATE flats SET number = number - 30000 WHERE tenant_id = 2;");
if (scenario.later) psql("postgres", `UPDATE bookings SET id = id + ${scenario.later.bookings}, created_at = created_at + interval '${scenario.later.days} days', check_in = check_in + ${scenario.later.days}, check_out = check_out + ${scenario.later.days};
SELECT setval(pg_get_serial_sequence('bookings', 'id'), ${1_775_000 + scenario.later.bookings});
VACUUM ANALYZE bookings;`);
const before = Object.fromEntries(copies.map((copy) => [`RELEASE_${copy.at(-1)}`, copy === scenario.held ? "2089" : String(release - 3)]));
compose(before, "up", "-d", ...copies);
for (const copy of copies) while (!(await ask(compose, before, copy))) await new Promise((done) => setTimeout(done, 300));
const { log, env } = await rollout({ release, from: release - 3, copies, held: scenario.held, compose, clock });
save("rollout.log", log);
compose(env, "up", "-d", "--no-deps", "proxy");
if (Date.now() > start - 20_000) throw new Error("Не успели прогреться: увеличьте PREPARE");
console.log(`Запись с ${new Date(start).toISOString()}, ${scenario.seconds} с`);
// Дежурный включает в базе журнал запросов и через несколько минут выключает. Часы базы не сдвинуты: разница — в clock.txt.
save("clock.txt", `${clock}\n`);
scenario.queries?.forEach((second, off) =>
  setTimeout(() => psql("postgres", `ALTER SYSTEM SET log_statement = '${off ? "none" : "all"}'; ALTER SYSTEM SET log_line_prefix = '%m %a [%p] '; SELECT pg_reload_conf();`), start + second * 1000 - Date.now()));
await promisify(execFile)("docker", ["compose", "run", "--rm", "-T", "recorder", "node", "/stand/capture/record.mjs", name, String(start)], { cwd, env: around(env) });
save("releases.jsonl", `${(await Promise.all(copies.map((copy) => ask(compose, env, copy)))).map((answer) => JSON.stringify(answer)).join("\n")}\n`);
for (const copy of copies) save(`${copy}.log`, compose(env, "logs", "--no-color", "--no-log-prefix", copy));
if (scenario.queries) save("postgres.log", compose(env, "logs", "--no-color", "--no-log-prefix", "postgres").split("\n").filter((line) => line.includes(" server-")).join("\n"));
if (scenario.probe) {
  // Тот же запрос, что в FlatsTable.byNumber, от имени сервера: сначала назвать заказчика, потом спросить квартиру.
  const [flat] = scenario.probe.flats;
  save("row.txt", [2, 1].map((tenant) => psql("klyuch_app", `BEGIN;
SELECT set_config('app.tenant', '${tenant}', true);
SELECT number, title, city, address, night_price AS "nightPrice" FROM flats WHERE tenant_id = $1 AND number = $2 \\bind ${tenant} ${flat} \\g
COMMIT;
`)).join("\n"));
  const inside = "fetch('http://localhost:3001/connections').then((r)=>r.text()).then(console.log)";
  save("connections.jsonl", copies.map((copy) => JSON.stringify({ copy, connections: JSON.parse(compose(env, "exec", "-T", copy, "node", "-e", inside)) })).join("\n") + "\n");
}
save("machine-after.txt", machine());
console.log(`Готово: ${out}`);
