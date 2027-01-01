// Съёмка дела ten-seconds.
//   node capture/far.mjs today|yesterday|smoke <куда писать>     запуск из папки autumn-2032
// today — 26 октября с 10:40, четвёртая копия на новой площадке; yesterday — накануне, все четыре на старой.
// Образы собирает сам: общий из image/ и к нему инструменты сцены. Имена — переменные BASE и IMAGE.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RUNS = {
  today: { from: "2032-10-26T10:40:00+03:00", seconds: 2400, seed: 1026, fourth: "new", look: 1500 },
  yesterday: { from: "2032-10-25T10:40:00+03:00", seconds: 900, seed: 1025, fourth: "old" },
  smoke: { from: "2032-10-26T10:40:00+03:00", seconds: 75, seed: 1, fourth: "new", look: 20 },
};
const [name, to] = process.argv.slice(2);
const run = RUNS[name];
if (!run || !to) throw new Error(`Нужны прогон и папка. Прогоны: ${Object.keys(RUNS).join(", ")}`);
const cwd = join(dirname(fileURLToPath(import.meta.url)), "../far-copy");
const out = resolve(to, `far-${name}`);
mkdirSync(out, { recursive: true });
const project = process.env.COMPOSE_PROJECT_NAME ?? "zubrilka-s20c-f";
const base = process.env.BASE ?? "zubrilka-s20c";
const image = process.env.IMAGE ?? "zubrilka-far-copy";
const OLD = process.env.OLD ?? "198.19.72";
const NEW = process.env.NEW ?? "198.19.73";
execFileSync("docker", ["build", "-q", "-t", base, "../image"], { cwd, stdio: "inherit" });
execFileSync("docker", ["build", "-q", "-t", image, "--build-arg", `BASE=${base}`, "."], { cwd, stdio: "inherit" });

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const env = { ...process.env, COMPOSE_PROJECT_NAME: project, IMAGE: image, OUT: out, CLOCK: "+0s", FOURTH: run.fourth };
const compose = (...args) => execFileSync("docker", ["compose", ...args], { cwd, env, encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "ignore"] });
const save = (file, text) => writeFileSync(join(out, file), text);
const fourth = run.fourth === "new" ? "app-4" : "app-4-old";
const COPIES = ["app-1", "app-2", "app-3", fourth];

compose("down", "-v");
compose("up", "-d", "--wait", "postgres");
const start = Date.now() + 15_000;
env.CLOCK = `+${Math.round((Date.parse(run.from) - start) / 1000)}s`;
// Сначала шлюзы и дороги: копия не должна узнать размер дороги до того, как экран закрыли.
compose("up", "-d", "--no-recreate", "gate-old", "gate-new", "base-road");
compose("up", "-d", "--no-recreate", ...COPIES, "door-1", "people");
if (Date.now() > start - 1000) throw new Error("Не успели подготовиться");
await wait(start - Date.now());
console.log(`Запись ${name}, ${run.seconds} с, часы ${env.CLOCK}`);

/** Что дежурный набирал в консоли, пока всё это шло. Команда и её вывод — как на экране. Часы командам не сдвигаем: ping сбивается. */
function look(file, machine, lines) {
  const typed = lines.map((line) => {
    const { stdout, stderr } = spawnSync("docker", ["compose", "exec", "-T", "-e", "LD_PRELOAD=", machine, "sh", "-c", line], { cwd, env, encoding: "utf8" });
    return `${machine}$ ${line}\n${`${stdout}${stderr}`.trimEnd()}`;
  }).join("\n");
  save(file, `${typed}\n`);
}
const CURL = "curl -s -o /dev/null -m 15 -w '%{http_code} %{time_total}s\\n'";
if (run.look)
  setTimeout(() => {
    const far = `http://${NEW}.14:3000`;
    look("curl-inside.txt", "app-4", ["/search?city=kazan", "/flats/2417", "/ready"].map((path) => `${CURL} http://localhost:3000${path}`));
    look("curl-door.txt", "door-1", ["/search?city=kazan", "/flats/2417", "/ready"].map((path) => `${CURL} ${far}${path}`));
    look("ping.txt", "app-4", [64, 1000, 1300, 1400].map((size) => `ping -c 3 -i 0.4 -W 1 -M do -s ${size} ${OLD}.21 | grep -E 'bytes of data|received'`));
    look("addresses.txt", "door-1", [`ping -c 3 -i 0.4 -W 1 ${NEW}.14 | grep received`]);
  }, run.look * 1000);

const ips = COPIES.map((copy, i) => (copy === "app-4" ? `${NEW}.14` : `${OLD}.${11 + i}`)).join(",");
await new Promise((done, fail) => spawn("docker", ["compose", "exec", "-T", "people", "node", "/stand/people.mjs", String(run.seconds), String(run.seed), ips], { cwd, env, stdio: "inherit" }).on("exit", (code) => (code ? fail(new Error(`Гости: код ${code}`)) : done())));
for (const copy of COPIES) save(`${copy.replace("-old", "")}.log`, compose("logs", "--no-color", "--no-log-prefix", copy));
for (const file of ["access", "error"]) save(`door-1-${file}.log`, compose("exec", "-T", "door-1", "cat", `/var/log/nginx/${file}.log`));
compose("down", "-v");
console.log(`Готово: ${out}`);
