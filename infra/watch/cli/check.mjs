import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { CODE, print, TRACES } from "../outside/files.mjs";
import { currentLesson, fixLineEnds, FOLDER, layOut } from "./folder.mjs";
import { calm, door, forgetUndo, LAB, PROGRAMS, run, sql, Stop, until } from "./world.mjs";

export const lessons = readdirSync(`${LAB}/lessons`).filter((name) => /^3-\d$/.test(name)).sort();
export const loadLesson = async (lesson) => (await import(`${LAB}/lessons/${lesson}/lesson.mjs`)).default;
export const readSolution = (lesson, number) => readFileSync(`${LAB}/lessons/${lesson}/solutions/${number}.diff`, "utf8").trimEnd();

/** Всё ли поднято: без этого проверять нечего. */
export async function doctor() {
  const asked = await Promise.all([...PROGRAMS, "base", "kitchen"].map((name) => door(name).then(() => null, () => name)));
  const silent = asked.filter(Boolean);
  for (const [name, url] of [["prometheus", "http://prometheus:9090/-/ready"], ["vlogs", "http://vlogs:9428/health"]]) {
    if (!(await until(() => fetch(url).then(({ ok }) => ok, () => false), 10_000, 300))) silent.push(name);
  }
  if (silent.length > 0) throw new Stop(`Не отвечают: ${silent.join(", ")}. На своём компьютере, в папке infra/watch: docker compose up -d. Не помогло — docker compose logs --tail 30 ${silent[0]}`);
}

export function demandLesson(lesson) {
  const opened = currentLesson();
  if (opened !== lesson) throw new Stop(`${opened ? `Сейчас открыт урок ${opened}` : "Урок ещё не начат"}. Сначала: lab start ${lesson}`);
  const missing = PROGRAMS.find((name) => !existsSync(`${FOLDER}/${name}.mjs`));
  if (missing) throw new Stop(`В папке ~/breakfast нет ${missing}.mjs. Вернуть урок к началу: lab start ${lesson}. Ваши файлы останутся в папке old.`);
}

/**
 * Урок с начала: файлы, база, кухня. Программы на это время стоят, иначе они успеют поработать с новой базой по старым файлам.
 * Возвращает папку, куда отложены прежние файлы, или null.
 */
export async function begin(lesson, options) {
  await Promise.all(PROGRAMS.map((name) => door(name, "/stop")));
  try {
    const config = await loadLesson(lesson);
    const kept = layOut(lesson, options);
    await freshBase(config.fresh);
    await seed(config);
    await config.prepare?.();
    return kept;
  } finally {
    await Promise.all(PROGRAMS.map((name) => door(name, "/start")));
  }
}

/** Папка с данными и копии — с нуля. Без нужды не трогаем: это секунда. */
async function freshBase(demanded) {
  const wal = existsSync("/copies/wal") ? readdirSync("/copies/wal").length : 0;
  if (!demanded && existsSync("/data/main/PG_VERSION") && !existsSync("/copies/snapshots") && wal < 200) return;
  // Вторую базу ученик мог поднять рядом, у себя в терминале.
  for (const side of readdirSync("/home/duty").filter((name) => existsSync(`/home/duty/${name}/postmaster.pid`))) await run("pg_ctl", ["-D", `/home/duty/${side}`, "-m", "immediate", "stop"]);
  for (const name of readdirSync("/home/duty").filter((name) => existsSync(`/home/duty/${name}/PG_VERSION`))) rmSync(`/home/duty/${name}`, { recursive: true });
  await door("base", "/kill");
  for (const name of readdirSync("/data")) rmSync(`/data/${name}`, { recursive: true });
  for (const name of readdirSync("/copies")) rmSync(`/copies/${name}`, { recursive: true });
}

async function seed({ seed: extra } = {}) {
  forgetUndo();
  await door("base", "/start");
  if (!(await until(async () => (await door("base")).ready, 20_000, 200))) throw new Stop("База не поднимается: docker compose logs --tail 30 base");
  const { code, err } = await until(async () => {
    const made = await run("psql", ["-qX1", "-v", "ON_ERROR_STOP=1", "-f", `${LAB}/outside/seed.sql`, ...(extra ? ["-c", extra] : [])], { env: { ...process.env, PGOPTIONS: "-c client_min_messages=warning" } });
    return made.code === 0 || !/starting up|not yet accepting/.test(made.err) ? made : null;
  }, 15_000) ?? { code: 1, err: "база всё ещё запускается" };
  if (code !== 0) throw new Error(`Не получилось наполнить базу: ${err}`);
  await door("kitchen", "/forget");
}

/** Программы перечитали сохранённые файлы и отвечают. */
export async function settle() {
  const saved = (name) => print(name === "jaeger" ? TRACES : CODE);
  const all = [...PROGRAMS, "jaeger"];
  const states = {};
  const ready = await until(async () => {
    for (const name of all) states[name] = await door(name);
    // Упала уже дважды подряд — ждать нечего.
    return all.every((name) => states[name].loaded === saved(name) && (states[name].ready || states[name].falls > 1));
  }, 12_000, 200);
  if (ready && all.every((name) => states[name].ready)) return;
  const broken = all.filter((name) => !states[name].ready);
  const [first] = broken;
  if (!first) throw new Stop("Программы не успели перезапуститься. Попробуйте ещё раз.");
  throw new Stop(`Не запускается ${broken.join(", ")}:\n\n${firstError(states[first].said)}\n`);
}
/** Из ошибки Node — место и суть, без внутренностей. */
export const firstError = (said) => said.split("\n").filter((line) => line.trim() && !/^\s+at |^Node\.js v|node:internal|^Error: .*pipelines|\t(error|warn|info)\t|application version/.test(line)).slice(0, 6)
  .map((line) => `  ${line.replace("file:///home/duty/breakfast/", "").replace(/^\d{4}\/\d\d\/\d\d [\d:]+ /, "")}`).join("\n") || "  программа ничего не сказала";

/** Перед проверкой. */
export async function prepare({ withoutBase } = {}, say = () => {}) {
  const fixed = fixLineEnds();
  if (fixed.length > 0) say(`Редактор сохранил файл с концами строк Windows, исправлено: ${fixed.join(", ")}.`);
  await calm({ guests: false });
  await settle();
  if (!withoutBase && !(await sql`select 1`.catch(() => null))) throw new Stop("База не отвечает. Запустите её: base start");
}

/** Одно задание: список замечаний, пустой — верно. */
export async function checkTask(task) {
  const falls = async () => Object.fromEntries(await Promise.all(PROGRAMS.map(async (name) => [name, await door(name)])));
  const before = await falls();
  try {
    const problems = [await task.probe()].flat(Infinity).filter(Boolean).map((line) => `  ${line}`);
    if (problems.length === 0) return [];
    const after = await falls();
    const fallen = PROGRAMS.filter((name) => after[name].restarts > before[name].restarts);
    return [...problems, ...fallen.map((name) => `  Пока шла проверка, ${name} упала:\n${firstError(after[name].lastWords)}`)];
  } finally {
    await calm({ guests: false });
  }
}
