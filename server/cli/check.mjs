// Проверка заданий. Все задания — в коде сервера, и смотрит она только на поведение снаружи: что ответил, как быстро, сколько
// памяти занял, чем кончил. Перед каждым заданием база собирается заново, а сервер
// перезапускается: квартиры и брони прошлой попытки не должны мешать следующей.
import { existsSync } from "node:fs";
import { fingerprint } from "../app/sources.mjs";
import { SRC } from "./code.mjs";
import { openDatabase } from "./db.mjs";
import { withDebugger } from "./debugger.mjs";
import { get, keeper, neighbors } from "./http.mjs";
import { until } from "./measure.mjs";
import { NO_SERVER, Stop } from "./world.mjs";

/** Уроки, где рядом с сервером живёт исполнитель. */
export const hasWorkers = (lesson) => /^[35]/.test(lesson);
/** Чужие системы уроков 5-* начинают с чистой книги. Остальным урокам они не нужны. */
export async function cleanOutside(lesson) {
  if (!lesson.startsWith("5")) return;
  await (await import("./shop.mjs")).cleanShop();
  // Хранилище нужно уроку о фотографиях и дню в конце практикума.
  if (/^5-[56]$/.test(lesson)) await (await import("./storage.mjs")).cleanStorage();
}

export const loadLesson = async (lesson) => (await import(`/lab/lessons/${lesson}/lesson.mjs`)).default;
export const solutionFile = (lesson, number) => `/lab/lessons/${lesson}/solutions/${number}.ts`;

/** Ждёт, пока надзиратель соберёт сохранённый код и запустит с ним свежий сервер. Возвращает причину, если не вышло. */
export async function freshServer() {
  if (!existsSync(SRC)) throw new Stop("Кода сервера ещё нет. Откройте урок: lab start 1-1");
  if (!(await keeper("GET /state"))) throw new Stop(NO_SERVER);
  let state;
  // Замечания по типам печатает отдельный процесс, и ему нужна память того же контейнера: дождёмся, пока он закончит.
  const settled = await until(async () => {
    state = await keeper("GET /state");
    return state?.hash === fingerprint(SRC) && state.status !== "building" && !state.checkingTypes;
  }, 60_000);
  if (!settled) return "Сервер так и не подхватил сохранённый код. Перезапустите его: docker compose restart server";
  await keeper("POST /restart");
  await until(async () => {
    state = await keeper("GET /state");
    return state.status === "broken" || (state.status === "running" && (await get("/health", { timeout: 1000 })).status === 200);
  }, 20_000);
  if (state.status === "broken") return `Сервер не работает. ${state.problem}`;
  if (state.status !== "running") return "Сервер не запустился. Причина — в журнале: docker compose logs server";
  // Исполнитель есть только в уроках 3-* и 5-*, у остальных список пуст.
  const ready = await until(async () => ((await keeper("GET /workers")) ?? []).every(({ state }) => state !== "starting"), 15_000);
  if (!ready) return "Исполнитель не запустился. Причина — в журнале: docker compose logs server";
  if (((await keeper("GET /workers")) ?? []).some(({ state }) => state === "gone")) return "Исполнитель падает сразу после запуска. Причина — в журнале: docker compose logs server";
  return null;
}

/**
 * В уроках 3-* и 5-* прошлая попытка могла оставить живого исполнителя. Он дотянулся бы до новой базы и до нового банка раньше,
 * чем его остановят, поэтому сначала всё убито, потом собрана база. count — сколько исполнителей нужно заданию.
 */
export async function calm(count = 1) {
  if (!(await keeper("POST /quiet"))) return;
  await keeper(`POST /workers?count=${count}`);
}

/** Очередь BullMQ чистая, а Redis на месте. Нужно одному уроку, остальные о Redis не знают. */
export async function cleanQueue({ redis }) {
  if (redis) await (await import("./redis.mjs")).clean();
}

/** Одно задание: список замечаний, пустой — верно. */
export async function checkTask(lesson, task) {
  if (hasWorkers(lesson)) await calm(task.workers);
  await cleanQueue(await loadLesson(lesson));
  await cleanOutside(lesson);
  await openDatabase(lesson);
  await keeper("POST /photos");
  await neighbors("reset", {});
  const trouble = await freshServer();
  if (trouble) return [`  ${trouble}`];
  const from = (await keeper("GET /state")).journal;
  const problems = await withDebugger((debug) => task.probe(debug)).catch((error) => {
    if (error instanceof Stop) return [`  ${error.message}`];
    throw error;
  }).finally(async () => {
    // Проверка выкатки останавливает сервер насовсем: вернём его, чтобы следующая команда нашла его работающим.
    if ((await keeper("GET /state")).status === "stopped") await freshServer();
  });
  const found = [problems].flat().filter(Boolean);
  const fell = (await keeper(`GET /journal?from=${from}`))?.find((line) => line.startsWith("СЕРВЕР УПАЛ"));
  if (fell && !found.some((line) => line.includes("Код выхода"))) found.push(`  Во время проверки сервер упал: ${fell.replace("СЕРВЕР УПАЛ. ", "")}`);
  await neighbors("reset", {});
  return found;
}
