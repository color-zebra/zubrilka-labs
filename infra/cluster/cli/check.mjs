import { existsSync, readdirSync, readFileSync } from "node:fs";
import { morning, settle } from "./cluster.mjs";
import { currentLesson, fixLineEnds, giveBack } from "./folder.mjs";
import { LAB, Stop, TOURS } from "./world.mjs";

export const lessons = readdirSync(`${LAB}/lessons`).filter((name) => /^2-\d$/.test(name)).sort();
export const loadLesson = async (lesson) => (await import(`${LAB}/lessons/${lesson}/lesson.mjs`)).default;
export const readSolution = (lesson, number) => readFileSync(`${LAB}/lessons/${lesson}/solutions/${number}.diff`, "utf8").trimEnd();

export function demandLesson(lesson) {
  const opened = currentLesson();
  if (opened !== lesson) throw new Stop(`${opened ? `Сейчас открыт урок ${opened}` : "Урок ещё не начат"}. Сначала: lab start ${lesson}`);
  if (!existsSync(`${TOURS}/deploy.sh`)) throw new Stop(`В папке ~/tours нет deploy.sh, выкатывать нечем. Вернуть урок к началу: lab start ${lesson}. Ваши файлы останутся в папке old.`);
}

/** Утро перед проверкой. Строки для ученика; пусто — всё выкатилось. */
export async function prepare({ outside } = {}) {
  const said = [];
  const fixed = fixLineEnds();
  if (fixed.length > 0) said.push(`Редактор сохранил файл с концами строк Windows, исправлено: ${fixed.join(", ")}.`);
  giveBack();
  const { broken, err } = await morning({ outside: () => outside?.(true) });
  if (broken) said.push(`deploy.sh остановился с ошибкой. Дальше неё CI не пойдёт:\n${err.split("\n").slice(-6).join("\n").replace(/^/gm, "  ")}`);
  await settle();
  return said;
}

/** Одно задание: список замечаний, пустой — верно. */
export async function checkTask(task) {
  return [await task.probe()].flat(Infinity).filter(Boolean).map((line) => `  ${line}`);
}
