// Папка ~/breakfast: она же папка breakfast на компьютере ученика.
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { FOLDER, list, print } from "../outside/files.mjs";
import { LAB } from "./world.mjs";

export { FOLDER } from "../outside/files.mjs";
const MARK = `${FOLDER}/.lesson`;
const ours = () => readdirSync(FOLDER).filter((name) => ![".gitkeep", ".lesson", "old"].includes(name));
const everything = () => print(() => true);
const readMark = () => (existsSync(MARK) ? JSON.parse(readFileSync(MARK, "utf8")) : {});

export const currentLesson = () => (ours().length > 0 ? readMark().lesson : null);
/** Когда начали урок. */
export const startedAt = () => readMark().at ?? 0;

/** Кладёт файлы урока. Прежние, если их правили, откладывает в папку old: имя папки — или null, если беречь нечего. */
export function layOut(lesson, { keep = true } = {}) {
  const { lesson: was, print: before } = readMark();
  const now = ours();
  const kept = keep && now.length > 0 && everything() !== before ? `old/${was ?? "files"}-${new Date().toLocaleString("sv").slice(5).replace(/[ :]/g, "-")}` : null;
  if (kept) mkdirSync(`${FOLDER}/${kept}`, { recursive: true });
  for (const name of now) {
    if (kept) renameSync(`${FOLDER}/${name}`, `${FOLDER}/${kept}/${name}`);
    else rmSync(`${FOLDER}/${name}`, { recursive: true });
  }
  cpSync(`${LAB}/healthy`, FOLDER, { recursive: true });
  if (existsSync(`${LAB}/lessons/${lesson}/files`)) cpSync(`${LAB}/lessons/${lesson}/files`, FOLDER, { recursive: true, force: true });
  list().filter((file) => file.endsWith(".sh")).forEach((file) => chmodSync(`${FOLDER}/${file}`, 0o755));
  writeFileSync(MARK, JSON.stringify({ lesson, print: everything(), at: Date.now() }));
  return kept;
}

/** Редактор на Windows мог сохранить концы строк по-своему, и bash на них спотыкается. Возвращает имена исправленных. */
export function fixLineEnds() {
  return list().filter((file) => {
    const text = readFileSync(`${FOLDER}/${file}`, "utf8");
    if (!text.includes("\r")) return false;
    writeFileSync(`${FOLDER}/${file}`, text.replace(/\r\n?/g, "\n"));
    return true;
  });
}
