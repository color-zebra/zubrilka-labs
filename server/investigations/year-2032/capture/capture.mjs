// Снимает один сценарий: поднимает базу, Redis, четыре копии и прокси, запускает записывалку и забирает журналы.
//   node capture/capture.mjs <сценарий> <куда писать>      запуск из папки year-2032
// Убрать всё за собой: docker compose down -v
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, freemem } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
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

/** От запуска до начала записи: поднять копии и прогреть. */
const PREPARE = 60_000;
const start = Date.now() + PREPARE;
const clockAt = (time, moment) => String(Date.parse(time) - moment);
const env = { ...process.env, CLOCK_SHIFT: clockAt(scenario.from, start), RELEASE: String(scenario.release), OUT: out };
const compose = (args, { input, ...more } = {}) =>
  execFileSync("docker", ["compose", ...args], { cwd, env: { ...env, ...more }, input, encoding: "utf8", maxBuffer: 1 << 30, stdio: [input ? "pipe" : "ignore", "pipe", args.includes("recorder") ? "inherit" : "ignore"] });
const save = (file, text) => writeFileSync(join(out, file), text);
const psql = (text) => compose(["exec", "-T", "postgres", "psql", "-X", "-U", "postgres", "klyuch", "-c", text]);
const redis = (...args) => compose(["exec", "-T", "redis", "redis-cli", ...args]).trimEnd();

/** Чем занята машина. Чужие контейнеры — одним числом, без имён. */
function machine() {
  const rows = execFileSync("docker", ["stats", "--no-stream", "--format", "{{.Name}} {{.CPUPerc}}"], { encoding: "utf8" }).trim().split("\n");
  const others = rows.filter((row) => !row.startsWith("zubrilka-s16c"));
  const cpu = others.reduce((sum, row) => sum + Number.parseFloat(row.split(" ")[1]), 0);
  return `${new Date().toISOString()} потоков ${cpus().length}, свободно памяти ${(freemem() / 1e9).toFixed(1)} ГБ; прочие контейнеры: ${others.length}, процессор ${cpu.toFixed(0)} % одного ядра\n`;
}

compose(["down", "-v"]);
save("machine.txt", machine());
compose(["up", "-d", "--wait", "postgres", "redis"]);
if (scenario.run === "bank") {
  // Ночная сверка того же дня: список сотрудников присылает банк, часы у программы стоят на четырёх утра.
  save("employees.json", compose(["exec", "-T", "postgres", "psql", "-XAt", "-U", "postgres", "klyuch", "-c", "SELECT json_agg(json_build_object('id', scim_id, 'email', email, 'active', active)) FROM people WHERE company_id = 1"]));
  save("night-check.log", compose(["run", "--rm", "-T", "recorder", "node", "/stand/app/start.mjs", "night-check.js"], { PGUSER: "postgres", CLOCK_SHIFT: clockAt("2032-04-29T04:00:02+03:00", Date.now() + 2500) }));
}
compose(["up", "-d", ...copies]);
compose(["up", "-d", "--no-deps", "proxy"]);
if (Date.now() > start - 15_000) throw new Error("Не успели прогреться: увеличьте PREPARE");
console.log(`Запись с ${new Date(start).toISOString()}, ${scenario.seconds} с`);
compose(["run", "--rm", "-T", "recorder", "node", "/stand/capture/record.mjs", name, String(start)]);

/** Команды дежурного сразу после записи: сама команда и её вывод. */
const commands = [];
const show = (command, output) => commands.push(`${command}\n${output.trimEnd()}\n`);
const about = existsSync(join(out, "about.json")) ? JSON.parse(readFileSync(join(out, "about.json"), "utf8")) : {};
if (scenario.run === "bank") {
  const key = `session:${about.session}`;
  show(`$ redis-cli GET ${key}`, redis("GET", key));
  show(`$ redis-cli TTL ${key}`, redis("TTL", key));
  const departments = `SELECT d.code, d.title, pd.added_at FROM people_departments AS pd JOIN departments AS d ON d.id = pd.department_id WHERE pd.person_id = 3217 ORDER BY pd.added_at`;
  show(`klyuch=# ${departments};`, psql(departments));
  const deputies = "SELECT pd.person_id, d.title, pd.since, pd.until FROM deputies AS pd JOIN departments AS d ON d.id = pd.department_id WHERE d.company_id = 1 ORDER BY pd.person_id";
  show(`klyuch=# ${deputies};`, psql(deputies));
  const several = "SELECT person_id, count(*) AS departments, max(added_at) AS last_added FROM people_departments GROUP BY person_id HAVING count(*) > 1 ORDER BY last_added";
  show(`klyuch=# ${several};`, psql(several));
}
if (scenario.run === "hall") {
  for (const address of about.addresses) for (const command of ["GET", "TTL"]) show(`$ redis-cli ${command} login:address:${address}`, redis(command, `login:address:${address}`));
}
save("commands.txt", commands.join("\n"));
for (const copy of copies) save(`${copy}.log`, compose(["logs", "--no-color", "--no-log-prefix", copy]));
save("machine-after.txt", machine());
console.log(`Готово: ${out}`);
