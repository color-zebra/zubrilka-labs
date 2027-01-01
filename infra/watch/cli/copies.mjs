// Снимки базы, непрерывный журнал и копия рядом — глазами проверки.
import { appendFileSync, cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { run, sql, until } from "./world.mjs";

export const SNAPSHOTS = "/copies/snapshots";
export const WAL = "/copies/wal";
const TRUTH = "/data/.lab.json"; // что на самом деле случилось: записано при подготовке урока
export const remember = (facts) => writeFileSync(TRUTH, JSON.stringify(facts));
export const recall = () => (existsSync(TRUTH) ? JSON.parse(readFileSync(TRUTH, "utf8")) : null);

const need = async (command, args) => {
  const { code, out, err } = await run(command, args);
  if (code !== 0) throw new Error(`${command}: ${err}`);
  return out;
};
/** Часы базы по поясу «Ключа». */
export const clock = async () => (await sql`select to_char(clock_timestamp() at time zone 'Etc/GMT-3', 'YYYY-MM-DD HH24:MI:SS.MS') || '+03' as now`)[0].now;
export async function snapshot() {
  const name = (await clock()).slice(0, 19).replace(" ", "_").replaceAll(":", "-");
  await need("pg_basebackup", ["-D", `${SNAPSHOTS}/${name}`, "-c", "fast", "--no-sync"]);
  return name;
}
/** Текущий кусок журнала закончен и лежит у копий. Имя куска. */
export async function shipWal() {
  const [{ file }] = await sql`select pg_walfile_name(pg_switch_wal()) as file`;
  if (!(await until(() => existsSync(`${WAL}/${file}`), 8000, 50))) throw new Error(`кусок журнала ${file} не уехал в архив`);
  return file;
}

/** Вопрос базе на другом порту этого же терминала. null — не отвечает. */
export async function askSide(port, query) {
  const { code, out } = await run("psql", ["-h", "localhost", "-p", String(port), "-XAtc", query], { env: { ...process.env, PGCONNECT_TIMEOUT: "3" } });
  return code === 0 ? out.trim() : null;
}

/** Поднимает снимок с журналом во временной папке, спрашивает и убирает за собой: { up, answer, error }. */
export async function tryCopy(from, query, { port = 5439, wal = WAL } = {}) {
  const side = "/tmp/lab-side";
  const stop = () => run("pg_ctl", ["-D", side, "-m", "immediate", "stop"]);
  await stop();
  rmSync(side, { recursive: true, force: true });
  try {
    cpSync(from, side, { recursive: true });
    if (!existsSync(`${side}/PG_VERSION`)) return { up: false, error: "в нём нет файлов базы" };
    await need("chmod", ["700", side]);
    appendFileSync(`${side}/postgresql.conf`, `\nport = ${port}\nlisten_addresses = 'localhost'\narchive_mode = off\nhot_standby = off\nlog_statement = none\nrestore_command = 'cp ${wal}/%f %p'\n`);
    writeFileSync(`${side}/recovery.signal`, "");
    rmSync("/tmp/lab-side.log", { force: true });
    await run("pg_ctl", ["-D", side, "-l", "/tmp/lab-side.log", "start"]);
    // Пока журнал не проигран, база никого не пускает.
    const up = await until(async () => {
      if (!existsSync(`${side}/postmaster.pid`)) return "умерла";
      return (await run("pg_isready", ["-q", "-h", "localhost", "-p", String(port)])).code === 0 && "готова";
    }, 20_000, 100);
    if (up !== "готова") return { up: false, error: /(?:FATAL|PANIC): +(.*)/.exec(readFileSync("/tmp/lab-side.log", "utf8"))?.[1] ?? "не запустилась" };
    const { code: bad, out, err } = await run("psql", ["-h", "localhost", "-p", String(port), "-XAtc", query]);
    return bad === 0 ? { up: true, answer: out.trim() } : { up: true, answer: null, error: err.trim().split("\n")[0].replace(/^ERROR: +/, "") };
  } finally {
    await stop();
    rmSync(side, { recursive: true, force: true });
  }
}
export const list = (folder) => (existsSync(folder) ? readdirSync(folder).sort() : []);
