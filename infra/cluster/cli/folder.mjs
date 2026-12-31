// Папка ~/tours: она же папка tours на компьютере ученика.
import { chmodSync, chownSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { LAB, TOURS } from "./world.mjs";

const KEEP = new Set([".gitkeep", ".lesson", "old"]);
const MARK = `${TOURS}/.lesson`;
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`]));
const ours = () => readdirSync(TOURS).filter((name) => !KEEP.has(name));
const files = () => ours().flatMap((name) => (statSync(`${TOURS}/${name}`).isDirectory() ? walk(`${TOURS}/${name}`) : [`${TOURS}/${name}`]));
const print = () => createHash("sha1").update(files().sort().map((file) => `${file}\n${readFileSync(file, "utf8")}`).join("\n")).digest("hex");
const readMark = () => (existsSync(MARK) ? JSON.parse(readFileSync(MARK, "utf8")) : {});

export const currentLesson = () => (ours().length > 0 ? readMark().lesson : null);

/** Кладёт файлы урока. Прежние, если их правили, откладывает в папку old: имя папки — или null, если беречь нечего. */
export function layOut(lesson, { keep = true } = {}) {
  let kept = null;
  const { lesson: was, print: before } = readMark();
  const now = ours();
  if (now.length > 0) {
    kept = keep && print() !== before ? `old/${was ?? "files"}-${new Date().toISOString().slice(5, 19).replace(/[T:]/g, "-")}` : null;
    if (kept) mkdirSync(`${TOURS}/${kept}`, { recursive: true });
    for (const name of now) {
      if (kept) renameSync(`${TOURS}/${name}`, `${TOURS}/${kept}/${name}`);
      else rmSync(`${TOURS}/${name}`, { recursive: true });
    }
  }
  cpSync(`${LAB}/healthy`, TOURS, { recursive: true });
  if (existsSync(`${LAB}/lessons/${lesson}/files`)) cpSync(`${LAB}/lessons/${lesson}/files`, TOURS, { recursive: true, force: true });
  chmodSync(`${TOURS}/deploy.sh`, 0o755);
  writeFileSync(MARK, JSON.stringify({ lesson, print: print() }));
  giveBack();
  return kept;
}

/** Файлы, которые создал контейнер, принадлежат хозяину папки: на Linux он правит их без sudo. */
export function giveBack() {
  const { uid, gid } = statSync(TOURS);
  const give = (path) => {
    chownSync(path, uid, gid);
    if (statSync(path).isDirectory()) readdirSync(path).forEach((name) => give(`${path}/${name}`));
  };
  readdirSync(TOURS).forEach((name) => give(`${TOURS}/${name}`));
}

/** Редактор на Windows мог сохранить концы строк по-своему, и bash на них спотыкается. Возвращает имена исправленных. */
export function fixLineEnds() {
  const fixed = [];
  for (const file of files()) {
    const text = readFileSync(file, "utf8");
    if (!text.includes("\r")) continue;
    writeFileSync(file, text.replace(/\r\n?/g, "\n"));
    fixed.push(file.slice(TOURS.length + 1));
  }
  return fixed;
}
