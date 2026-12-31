// Съёмка дела photos-gone.
//   node capture/photos.mjs evening|morning|smoke <куда писать> [мир]     запуск из папки autumn-2032
// evening — 13 октября с 17:45: в 18:05 выключают старую машину, в 18:15 правят записи имени. morning — 14 октября с 9:40.
// Убрать за собой: docker compose -f photos/compose.yaml down -v
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RUNS = {
  evening: { from: "2032-10-13T17:45:00+03:00", seconds: 5700, oldOff: 1212, records: 1808, seed: 1013 },
  morning: { from: "2032-10-14T09:40:00+03:00", seconds: 3600, seed: 1014 },
  smoke: { from: "2032-10-13T18:00:00+03:00", seconds: 50, oldOff: 12, records: 22, seed: 1 },
  "smoke-morning": { from: "2032-10-14T09:40:00+03:00", seconds: 40, seed: 2 },
};
const [name, to, world = "real"] = process.argv.slice(2);
const run = RUNS[name];
if (!run || !to) throw new Error(`Нужны прогон и папка. Прогоны: ${Object.keys(RUNS).join(", ")}`);
const cwd = join(dirname(fileURLToPath(import.meta.url)), "../photos");
const out = resolve(to, world === "real" ? name : `${name}-${world}`);
mkdirSync(out, { recursive: true });
const project = process.env.COMPOSE_PROJECT_NAME ?? "zubrilka-s20c";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const PREPARE = 25_000;
let start = Date.now() + PREPARE;
let env = { ...process.env, MSYS_NO_PATHCONV: "1", COMPOSE_PROJECT_NAME: project, OUT: out, WORLD: world, CLOCK: `+${Math.round((Date.parse(run.from) - start) / 1000)}s` };
const compose = (...args) => execFileSync("docker", ["compose", ...args], { cwd, env, encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "inherit"] });
/** Команда дежурного: вывод и ошибки вместе, как в окне терминала. */
const at = (machine, command) => {
  const { stdout, stderr } = spawnSync("docker", ["compose", "exec", "-T", machine, "bash", "-c", `${command} 2>&1`], { cwd, env, encoding: "utf8" });
  return (stdout + stderr).trimEnd();
};
const save = (file, text) => writeFileSync(join(out, file), text);
const events = [];
const note = (what) => events.push(JSON.stringify({ second: Math.round((Date.now() - start) / 1000), what }));

// Образ собираем один раз и до отсчёта, иначе машины собирали бы его наперегонки.
execFileSync("docker", ["compose", "build", "keys"], { cwd, env, stdio: "inherit" });
compose("down", "-v");
start = Date.now() + PREPARE;
env.CLOCK = `+${Math.round((Date.parse(run.from) - start) / 1000)}s`;
compose("run", "--rm", "-T", "keys");
compose("up", "-d", "names", "resolvers", "files", "site", "guests", "office", "phone", ...(run.oldOff ? ["old"] : []));
const applyRecords = () => {
  at("names", "cp /zone/after.zone /zone/kluch-files.example.zone && nsd-checkzone kluch-files.example /zone/kluch-files.example.zone && kill -HUP $(cat /run/nsd.pid)");
  note("records");
};
if (!run.records) applyRecords();
if (Date.now() > start - 2000) throw new Error("Не успели подготовиться: увеличьте PREPARE");
await wait(start - Date.now());
console.log(`Запись ${name}, ${run.seconds} с, часы ${env.CLOCK}`);

const usage = [];
const timers = [
  setInterval(() => {
    const [cpu, memory] = execFileSync("docker", ["stats", "--no-stream", "--format", "{{.CPUPerc}};{{.MemUsage}}", `${project}-files-1`], { encoding: "utf8" }).trim().split(";");
    usage.push(JSON.stringify({ second: Math.round((Date.now() - start) / 1000), cpu, memory }));
  }, 30_000),
];
if (run.oldOff) setTimeout(() => {
  save("old-access.log", at("old", "cat /var/log/nginx/access.log"));
  compose("stop", "-t", "2", "old");
  note("old off");
}, run.oldOff * 1000);
if (run.records) setTimeout(applyRecords, run.records * 1000);

const guests = new Promise((done, fail) => {
  import("node:child_process").then(({ spawn }) => spawn("docker", ["compose", "exec", "-T", "guests", "node", "/stand/guests.mjs", String(run.seconds), String(run.seed)], { cwd, env, stdio: "inherit" }).on("exit", (code) => (code ? fail(new Error(`Гости: код ${code}`)) : done())));
});
// Команды дежурного — пока гости ещё ходят: у посредников тогда есть что вспомнить.
const commands = [];
const show = (machine, command) => commands.push(`[${machine}]$ ${command}\n${at(machine, command)}\n`);
if (!run.records) setTimeout(() => {
  for (const server of ["192.0.2.53", "192.0.2.129", "192.0.2.130", "192.0.2.131", "192.0.2.132", "192.0.2.133"])
    show("office", `dig +noall +answer @${server} kluch-files.example`);
  for (const server of ["192.0.2.53", "192.0.2.132"]) show("office", `dig +noall +answer @${server} kluch-files.example AAAA`);
  show("names", "cat /zone/kluch-files.example.zone");
  for (const host of ["kluch-files.example:443", "[2001:db8:20::20]:443"]) {
    const from = host.startsWith("[") ? "phone" : "office";
    show(from, `openssl s_client -connect ${host} -servername kluch-files.example -CAfile /keys/root.pem -verify_hostname kluch-files.example </dev/null`);
  }
  show("office", "nc -vz -w 5 kluch-files.example 443");
  show("phone", "nc -vz -w 5 kluch-files.example 443");
  show("office", "curl -sS -o /dev/null -w '%{http_code} %{remote_ip}\\n' --cacert /keys/root.pem https://kluch-files.example/");
  show("phone", "curl -sS -o /dev/null -w '%{http_code} %{remote_ip}\\n' --cacert /keys/root.pem https://kluch-files.example/");
  show("files", "ss -ltn");
  show("files", "grep -H 'listen\\|server_name' /etc/nginx/kluch/*.conf");
  save("commands.txt", commands.join("\n"));
}, (run.seconds - 15) * 1000);
await guests;
for (const timer of timers) clearInterval(timer);
await wait(3000);
save("files-access.log", at("files", "cat /var/log/nginx/access.log"));
save("files-error.log", at("files", "cat /var/log/nginx/error.log"));
save("site-access.log", at("site", "cat /var/log/nginx/access.log"));
save("usage.jsonl", `${usage.join("\n")}\n`);
save("events.jsonl", `${events.join("\n")}\n`);
compose("down", "-v");
console.log(`Готово: ${out}`);
