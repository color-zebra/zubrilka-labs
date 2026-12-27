// Код сервера в папке ученика: точка возвращает эталон, а то, что ученик менял, сначала копирует в сторону.
import { chownSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { WORKSPACE } from "./world.mjs";

const VERSIONS = "/lab/versions";
export const SRC = `${WORKSPACE}/server/src`;

/** Урок → папки из versions. Каждая следующая заменяет файлы предыдущей. */
export const checkpoints = new Map(
  readFileSync("/lab/checkpoints.tsv", "utf8").split("\n").filter((line) => line.trim() && !line.startsWith("#"))
    .map((line) => line.split("\t").map((cell) => cell.trim())).map(([lesson, layers]) => [lesson, layers.split(" ")]),
);
export const lessons = [...checkpoints.keys()];

/** Команда работает в контейнере от root; на Linux файлы должны достаться хозяину папки. */
export function giveToOwner(path) {
  const { uid, gid } = statSync(WORKSPACE);
  try {
    chownSync(path, uid, gid);
  } catch {
    // На Windows и Mac прав Linux у папки нет — там это не нужно.
  }
}

export function makeDir(dir) {
  if (existsSync(dir)) return;
  mkdirSync(dir, { recursive: true });
  giveToOwner(dir);
}

const readFiles = (dir) =>
  existsSync(dir) ? Object.fromEntries(readdirSync(dir).sort().map((name) => [name, readFileSync(`${dir}/${name}`, "utf8")])) : {};

export const readVersion = (lesson) => Object.assign({}, ...checkpoints.get(lesson).map((layer) => readFiles(`${VERSIONS}/${layer}`)));

const same = (a, b) => {
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => a[name]?.replaceAll("\r\n", "\n") === b[name]);
};

/** Кладёт код урока в workspace/server/src. Возвращает папку, куда ушёл код ученика, или null. */
export function putCode(lesson) {
  const wanted = readVersion(lesson);
  const mine = readFiles(SRC);
  if (same(mine, wanted)) return null;
  let saved = null;
  if (Object.keys(mine).length > 0 && !lessons.some((name) => same(mine, readVersion(name)))) {
    saved = `server-${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}`;
    cpSync(SRC, `${WORKSPACE}/${saved}`, { recursive: true });
    for (const name of ["", ...Object.keys(mine)]) giveToOwner(`${WORKSPACE}/${saved}/${name}`);
  }
  makeDir(`${WORKSPACE}/server`);
  makeDir(SRC);
  for (const name of Object.keys(mine)) if (!(name in wanted)) rmSync(`${SRC}/${name}`);
  for (const [name, text] of Object.entries(wanted)) {
    if (mine[name] === text) continue;
    writeFileSync(`${SRC}/${name}`, text);
    giveToOwner(`${SRC}/${name}`);
  }
  return saved;
}

/** Последняя строка объявления, которое начинается в строке from: без отступа и с концом «;» или «}». */
function endOf(lines, from) {
  let i = from;
  while (i < lines.length && !/^(?!\s).*[;}]$/.test(lines[i])) i += 1;
  return i;
}

/** Комментарий над объявлением уходит вместе с ним, если у нового есть свой. */
function putDeclaration(code, name, text) {
  const lines = code.trimEnd().split("\n");
  const old = lines.findIndex((line) => new RegExp(`^(export )?(async )?(const|let|function\\*?) ${name}\\b`).test(line));
  if (old >= 0) lines.splice(old, endOf(lines, old) - old + 1, text);
  else {
    const controller = lines.findIndex((line) => line.startsWith("@Controller"));
    if (controller >= 0) lines.splice(controller, 0, text, "");
    else lines.push("", text);
  }
  return `${lines.join("\n")}\n`;
}

/** Метод контроллера: заменяет одноимённый или встаёт в конец класса. */
function putMethod(code, name, text) {
  const method = `${text.split("\n").map((line) => line && `  ${line}`).join("\n")}\n`;
  const old = new RegExp(`(?: {2}@\\w+\\([^\\n]*\\)\\n)+ {2}(?:async )?${name}\\([\\s\\S]*?\\n {2}\\}\\n`);
  const end = code.lastIndexOf("}");
  return old.test(code) ? code.replace(old, () => method) : `${code.slice(0, end)}\n${method}${code.slice(end)}`;
}

/** Строка import: добавляется к другим, а если из того же места уже что-то взято, заменяет ту строку. */
function putImport(code, text) {
  const from = /from '([^']+)'/.exec(text)[1];
  const old = new RegExp(`^import [^;]*? from '${from.replaceAll(".", "\\.")}';$`, "m");
  const kind = /^import type/.test(text);
  const found = old.exec(code);
  return found && /^import type/.test(found[0]) === kind ? code.replace(old, () => text) : `${text}\n${code}`;
}

/** Кусок верхнего уровня без имени — process.on('SIGTERM', …): заменяет такой же или встаёт в конец. */
function putStatement(code, text) {
  const head = text.split("\n")[0].replace(/(async )?\(.*$/, "").trim() + text.split("\n")[0].match(/\('[^']+'/)[0];
  const lines = code.trimEnd().split("\n");
  const old = lines.findIndex((line) => line.startsWith(head));
  if (old >= 0) lines.splice(old, endOf(lines, old) - old + 1, text);
  else lines.push("", text);
  return `${lines.join("\n")}\n`;
}

/**
 * Подставляет эталон в код сервера; нужно самопроверке. Части эталона разделены пустой строкой: строки import, объявления верхнего
 * уровня, методы контроллера. Строка «// bookings.ts» говорит, что дальше — другой файл. Ответов может быть несколько, они ложатся
 * по очереди: чужой вариант — поверх эталона.
 */
export function putSolution(file, ...solutions) {
  const files = new Map();
  for (const solution of solutions) {
    let path = `${SRC}/${file}`;
    // Пустая строка внутри функции — не граница: следующая часть начинается без отступа.
    for (const part of solution.trim().split(/\n\n(?=\S)/)) {
      const [, other, text] = /^(?:\/\/ (\w+\.ts)\n)?([\s\S]*)$/.exec(part);
      if (other) path = `${SRC}/${other}`;
      let code = files.get(path) ?? readFileSync(path, "utf8");
      const imports = text.split(/(?<=;)\n(?=import )/);
      const declaration = /^(?:export )?(?:async )?(?:const|let|function\*?) (\w+)/m.exec(text);
      const method = /^(?:async )?(\w+)\([^\n]*(?:\{|\($|$)/m.exec(text.replace(/^@.*\n/gm, ""));
      if (text.startsWith("import ")) for (const line of imports) code = putImport(code, line);
      else if (/^\w+\.on\(/.test(text)) code = putStatement(code, text);
      else if (!text.startsWith("@") && declaration) code = putDeclaration(code, declaration[1], text);
      else code = putMethod(code, method[1], text);
      files.set(path, code);
    }
  }
  for (const [path, code] of files) writeFileSync(path, code);
}
