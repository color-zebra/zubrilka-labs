// Код сервера в папке ученика: точка возвращает эталон, а то, что ученик менял, сначала копирует в сторону.
import { chownSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { WORKSPACE } from "./world.mjs";

const VERSIONS = "/lab/versions";
const SERVER = `${WORKSPACE}/server`;
export const SRC = `${SERVER}/src`;
export const TESTS = `${SERVER}/tests`;
export const BORDERS = `${SERVER}/borders.mjs`;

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
  makeDir(dirname(dir));
  mkdirSync(dir);
  giveToOwner(dir);
}

/** Файлы папки вместе с подпапками: { "bookings/move.ts": текст }. */
export const readFiles = (dir) =>
  existsSync(dir)
    ? Object.fromEntries(readdirSync(dir, { recursive: true }).sort().filter((name) => statSync(`${dir}/${name}`).isFile())
      .map((name) => [name, readFileSync(`${dir}/${name}`, "utf8")]))
    : {};

/** Код слоя относительно папки server. В уроках 1-* слой — это содержимое src, в 2-* рядом с src лежат тесты и правила границ. */
const readLayer = (layer) =>
  existsSync(`${VERSIONS}/${layer}/src`)
    ? readFiles(`${VERSIONS}/${layer}`)
    : Object.fromEntries(Object.entries(readFiles(`${VERSIONS}/${layer}`)).map(([name, text]) => [`src/${name}`, text]));

/** Файл слоя, в котором написано только «// удалён», убирает файл прежнего слоя. */
const REMOVED = "// удалён";
export const readVersion = (lesson) =>
  Object.fromEntries(Object.entries(Object.assign({}, ...checkpoints.get(lesson).map(readLayer))).filter(([, text]) => text.trim() !== REMOVED));

/** Что в папке server — код: остальное, если ученик туда что-то положил, не трогаем. */
const isCode = (name) => /^(src|tests)\/|^borders\.mjs$/.test(name);
const readMine = () => Object.fromEntries(Object.entries(readFiles(SERVER)).filter(([name]) => isCode(name)));

const same = (a, b) => {
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => a[name]?.replaceAll("\r\n", "\n") === b[name]);
};

/** Кладёт код урока в workspace/server. Возвращает папку, куда ушёл код ученика, или null. */
export function putCode(lesson) {
  const wanted = readVersion(lesson);
  const mine = readMine();
  if (same(mine, wanted)) return null;
  let saved = null;
  if (Object.keys(mine).length > 0 && !lessons.some((name) => same(mine, readVersion(name)))) {
    saved = `server-${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}`;
    for (const name of Object.keys(mine)) {
      makeDir(dirname(`${WORKSPACE}/${saved}/${name}`));
      cpSync(`${SERVER}/${name}`, `${WORKSPACE}/${saved}/${name}`);
      giveToOwner(`${WORKSPACE}/${saved}/${name}`);
    }
  }
  makeDir(SRC);
  for (const name of Object.keys(mine)) {
    if (name in wanted) continue;
    rmSync(`${SERVER}/${name}`);
    // Папка модуля опустела — тоже лишняя.
    for (let dir = dirname(name); ![".", "src"].includes(dir) && readdirSync(`${SERVER}/${dir}`).length === 0; dir = dirname(dir)) rmdirSync(`${SERVER}/${dir}`);
  }
  for (const [name, text] of Object.entries(wanted)) {
    if (mine[name] === text) continue;
    makeDir(dirname(`${SERVER}/${name}`));
    writeFileSync(`${SERVER}/${name}`, text);
    giveToOwner(`${SERVER}/${name}`);
  }
  return saved;
}

/** Последняя строка объявления, которое начинается в строке from: без отступа и с концом «;» или «}». */
function endOf(lines, from) {
  // У стрелки, чьё тело начато с новой строки, последняя строка — с отступом: const f = () =>⏎  g();
  const end = lines[from].endsWith("=>") ? /^(?: {2})?(?!\s).*[;}]$/ : /^(?!\s).*[;}]$/;
  let i = from;
  while (i < lines.length && !end.test(lines[i])) i += 1;
  return i;
}

/** Комментарий над объявлением уходит вместе с ним, если у нового есть свой. */
function putDeclaration(code, name, text) {
  const lines = code.trimEnd().split("\n");
  const old = lines.findIndex((line) => new RegExp(`^(export )?(async )?(const|let|function\\*?|interface|type) ${name}\\b`).test(line));
  if (old >= 0) {
    const commented = /^(\/\*\*|\/\/)/.test(text) && /^(\/\*\*.*\*\/|\/\/.*)$/.test(lines[old - 1] ?? "");
    lines.splice(old - (commented ? 1 : 0), endOf(lines, old) - old + (commented ? 2 : 1), text);
  } else {
    const controller = lines.findIndex((line) => line.startsWith("@Controller"));
    if (controller >= 0) lines.splice(controller, 0, text, "");
    else lines.push("", text);
  }
  return `${lines.join("\n")}\n`;
}

/** Метод класса: заменяет одноимённый или встаёт в конец. У обработчика запроса над именем есть пометка, у остальных её нет. */
function putMethod(code, name, text) {
  const method = `${text.split("\n").map((line) => line && `  ${line}`).join("\n")}\n`;
  // Комментарий над методом уходит вместе с ним, если у нового есть свой.
  const comment = /^(\/\*\*|\/\/)/.test(text) ? "(?: {2}(?:/\\*\\*|//)[^\\n]*\\n)?" : "";
  const old = new RegExp(`${comment}(?: {2}@\\w+\\([^\\n]*\\)\\n)${text.startsWith("@") ? "+" : "*"} {2}(?:private )?(?:async )?${name}(?:<[^\\n(]*>)?\\([\\s\\S]*?\\n {2}\\}\\n`);
  // Конец класса, а не файла: после класса эталон мог дописать константу.
  const end = code.indexOf("\n}", code.search(/^(export )?class /m)) + 1;
  return old.test(code) ? code.replace(old, () => method) : `${code.slice(0, end)}\n${method}${code.slice(end)}`;
}

/** Поле класса: заменяет одноимённое или встаёт первым. */
function putField(code, name, text) {
  const field = `${text.replace(/^(?=.)/gm, "  ")}\n`;
  const old = new RegExp(`(?:  /\\*\\*[^\\n]*\\*/\\n)?  private (?:static )?(?:readonly )?${name}\\b[^\\n(]*;\\n`);
  return old.test(code) ? code.replace(old, () => field) : code.replace(/^export class [^\n]*\{\n/m, (head) => `${head}${field}\n`);
}

/** Строка import: добавляется к другим, а если из того же места уже что-то взято, заменяет ту строку. */
function putImport(code, text) {
  const from = /from '([^']+)'/.exec(text)[1];
  const old = new RegExp(`^import [^;]*? from '${from.replaceAll(".", "\\.")}';$`, "m");
  const kind = /^import type/.test(text);
  const found = old.exec(code);
  return found && /^import type/.test(found[0]) === kind ? code.replace(old, () => text) : `${text}\n${/^import /m.test(code) ? "" : "\n"}${code}`;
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

/** Имя файла в уроке — от папки src, а тесты и правила границ лежат рядом с ней. */
const pathOf = (name) => (isCode(name) && !name.startsWith("src/") ? `${SERVER}/${name}` : `${SRC}/${name}`);

/**
 * Подставляет эталон в код сервера; нужно самопроверке. Части эталона разделены пустой строкой: строки import, объявления верхнего
 * уровня, поля и методы класса. Строка «// bookings.ts» говорит, что дальше — другой файл, а «// tests/price.test.ts — файл целиком» —
 * что его не правят, а пишут заново. Ответов может быть несколько, они ложатся по очереди: чужой вариант — поверх эталона.
 */
export function putSolution(file, ...solutions) {
  const files = new Map();
  for (const solution of solutions) {
    let path = pathOf(file);
    let whole = false;
    // Пустая строка внутри функции — не граница: следующая часть начинается без отступа.
    for (const part of solution.trim().split(/\n\n(?=\S)/)) {
      const [, other, entire, text] = /^(?:\/\/ ([\w./-]+\.(?:ts|mjs))( — файл целиком)?\n)?([\s\S]*)$/.exec(part);
      if (other) {
        path = pathOf(other);
        whole = Boolean(entire);
        if (whole) files.set(path, "");
      }
      if (whole) {
        files.set(path, `${files.get(path)}${files.get(path) && "\n"}${text}\n`);
        continue;
      }
      let code = files.get(path) ?? readFileSync(path, "utf8");
      const imports = text.split(/(?<=;)\n(?=import )/);
      const declaration = /^(?:export )?(?:async )?(?:const|let|function\*?|interface|type) (\w+)/m.exec(text);
      const field = /^(?:\/\*\*.*\*\/\n)?private (?:static )?(?:readonly )?(\w+)(?: = |: )[^\n]*;$/.exec(text);
      const method = /^(?:private )?(?:async )?(\w+)(?:<[^\n(]*>)?\([^\n]*(?:\{|\($|$)/m.exec(text.replace(/^@.*\n/gm, ""));
      if (text.startsWith("import ")) for (const line of imports) code = putImport(code, line);
      else if (/^\w+\.on\(/.test(text)) code = putStatement(code, text);
      else if (field) code = putField(code, field[1], text);
      else if (!text.startsWith("@") && declaration) code = putDeclaration(code, declaration[1], text);
      else code = putMethod(code, method[1], text);
      files.set(path, code);
    }
  }
  for (const [path, code] of files) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, code);
  }
}
