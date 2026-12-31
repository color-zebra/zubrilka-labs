// Код урока — это набор файлов: { "src/model.ts": текст, "rules/tenants.md": текст }.
// Урок складывается из слоёв versions: 1-1 — сервер целиком, дальше — эталоны прошлых уроков и новые файлы.
import { chownSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { LAB, SERVER, WORKSPACE } from "./world.mjs";

export const lessons = readdirSync(`${LAB}/lessons`).filter((name) => /^\d-\d$/.test(name)).sort();
export const loadLesson = async (lesson) => (await import(`${LAB}/lessons/${lesson}/lesson.mjs`)).default;
export const readSolution = (lesson, number) => readFileSync(`${LAB}/lessons/${lesson}/solutions/${number}.ts`, "utf8").trim();

/** Файлы папки вместе с подпапками. */
export const readFiles = (dir) =>
  existsSync(dir)
    ? Object.fromEntries(readdirSync(dir, { recursive: true }).map((name) => name.replaceAll("\\", "/")).sort()
      .filter((name) => statSync(`${dir}/${name}`).isFile()).map((name) => [name, readFileSync(`${dir}/${name}`, "utf8")]))
    : {};

/** Последняя строка объявления, которое начинается в строке from: без отступа и с концом «;» или «}». */
function endOf(lines, from) {
  const end = lines[from].endsWith("=>") ? /^(?: {2})?(?!\s).*[;}]$/ : /^(?!\s).*[;}]$/;
  let i = from;
  while (i < lines.length && !end.test(lines[i])) i += 1;
  return i;
}

/** Комментарий над объявлением уходит вместе с ним, если у нового есть свой. */
function putDeclaration(code, name, text) {
  const lines = code.trimEnd().split("\n");
  const old = lines.findIndex((line) => new RegExp(`^(export )?(async )?(const|let|function\\*?|interface|type) ${name}\\b`).test(line));
  if (old < 0) return `${[...lines, "", text].join("\n")}\n`;
  const commented = /^(\/\*\*|\/\/)/.test(text) && /^(\/\*\*.*\*\/|\/\/.*)$/.test(lines[old - 1] ?? "");
  lines.splice(old - (commented ? 1 : 0), endOf(lines, old) - old + (commented ? 2 : 1), text);
  return `${lines.join("\n")}\n`;
}

/** Подставляет эталон в код. Части эталона разделены пустой строкой, каждая — объявление верхнего уровня: заменяет одноимённое. */
export function putSolution(files, file, solution) {
  let code = files[`src/${file}`];
  for (const part of solution.trim().split(/\n\n(?=\S)/)) {
    const name = /^(?:export )?(?:async )?(?:const|let|function\*?|interface|type) (\w+)/m.exec(part)[1];
    code = putDeclaration(code, name, part);
  }
  return { ...files, [`src/${file}`]: code };
}

/** Код начала урока; solved — сколько его первых заданий уже решено по эталону. */
export async function lessonCode(lesson, solved = 0) {
  let files = {};
  for (const name of lessons) {
    Object.assign(files, readFiles(`${LAB}/versions/${name}`));
    if (name === "1-1") for (const [rule, text] of Object.entries(readFiles(`${LAB}/data/rules`))) files[`rules/${rule}`] = text;
    const { tasks } = await loadLesson(name);
    const last = name === lesson;
    for (const [i, task] of tasks.entries()) if (!last || i < solved) files = putSolution(files, task.file, readSolution(name, i + 1));
    if (last) return files;
  }
}

/** Команда работает от root; на Linux файлы должны достаться хозяину папки. */
function giveToOwner(path) {
  const { uid, gid } = statSync(WORKSPACE);
  try {
    chownSync(path, uid, gid);
  } catch {
    // На Windows и Mac прав Linux у папки нет — там это не нужно.
  }
}

function makeDir(dir) {
  if (existsSync(dir)) return;
  makeDir(dirname(dir));
  mkdirSync(dir);
  giveToOwner(dir);
}

export function writeFiles(dir, files) {
  for (const [name, text] of Object.entries(files)) {
    makeDir(dirname(`${dir}/${name}`));
    writeFileSync(`${dir}/${name}`, text);
    giveToOwner(`${dir}/${name}`);
  }
}

const isOurs = (name) => /^(src|rules|evals)\/|^(?:contracts\.json|(?:flats|queue)\.json|(?:questions|calls)\.tsv)$/.test(name);
/** Код ученика; остальное, если он туда что-то положил, не трогаем. */
export const readMine = () => Object.fromEntries(Object.entries(readFiles(SERVER)).filter(([name]) => isOurs(name)).map(([name, text]) => [name, text.replaceAll("\r\n", "\n")]));

const same = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((name) => a[name] === b[name]);

/** Чей это код: последний урок, файлы которого уже на месте. */
export function lessonOf(files) {
  const seen = new Set();
  return lessons.filter((name) => {
    const fresh = Object.keys(readFiles(`${LAB}/versions/${name}`)).filter((file) => !seen.has(file));
    for (const file of fresh) seen.add(file);
    return fresh.length > 0 && fresh.every((file) => file in files);
  }).at(-1);
}

/** Кладёт код урока в workspace/server. Возвращает папку, куда ушёл прежний код, или null, если беречь нечего. */
export async function openLesson(lesson) {
  const wanted = await lessonCode(lesson);
  const mine = readMine();
  let saved = null;
  if (same(mine, wanted)) return saved;
  const untouched = Object.keys(mine).length === 0 || (await Promise.all(lessons.map(async (name) => same(mine, await lessonCode(name))))).some(Boolean);
  if (!untouched) {
    saved = `server-${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}`;
    for (const name of Object.keys(mine)) {
      makeDir(dirname(`${WORKSPACE}/${saved}/${name}`));
      cpSync(`${SERVER}/${name}`, `${WORKSPACE}/${saved}/${name}`);
      giveToOwner(`${WORKSPACE}/${saved}/${name}`);
    }
  }
  for (const name of Object.keys(mine)) if (!(name in wanted)) rmSync(`${SERVER}/${name}`);
  writeFiles(SERVER, wanted);
  return saved;
}
