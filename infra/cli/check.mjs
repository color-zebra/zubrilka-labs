import { readFileSync, readdirSync } from "node:fs";
import { root } from "./machines.mjs";
import { LAB, NET, Stop, sleep } from "./world.mjs";

export const lessons = readdirSync(`${LAB}/lessons`).filter((name) => /^\d-\d$/.test(name)).sort();
export const loadLesson = async (lesson) => (await import(`${LAB}/lessons/${lesson}/lesson.mjs`)).default;
/** В решениях — адреса обычной сети 10.77.0.*. Если лаборатория поднята в другой, подставляем её. */
export const ownNet = (text) => text.replaceAll("10.77.0.", `${NET}.`);
export const readSolution = (lesson, number) => ownNet(readFileSync(`${LAB}/lessons/${lesson}/solutions/${number}.sh`, "utf8").trim());

export async function currentLesson() {
  const { out } = await root("app", "cat /var/lib/lab/lesson");
  if (!out) return null;
  const { out: marker } = await root("app", "cat /var/uborka/.urok");
  if (marker !== out) throw new Stop(`Диск с данными «Уборки» пуст: он живёт в памяти, и после остановки контейнеров его не остаётся. Начните урок заново: lab start ${out}`);
  return out;
}

/** Одно задание: список замечаний, пустой — верно. */
export async function checkTask(task) {
  // nginx перечитывает настройки не мгновенно: первую долю секунды ещё отвечает по прежним.
  await sleep(700);
  const problems = [await task.probe()].flat(Infinity).filter(Boolean);
  return problems;
}
