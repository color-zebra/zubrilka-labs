// Код сервера «Ключа» в папке ученика: точка возвращает эталон, а то, что ученик менял, сначала копирует в сторону.
import { chownSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { checkpoints } from "./checkpoints.mjs";

const VERSIONS = "/lab/server/versions";

/** Команда работает в контейнере от root; на Linux файлы должны достаться хозяину папки. */
export function giveToOwner(path, workspace) {
  const { uid, gid } = statSync(workspace);
  try {
    chownSync(path, uid, gid);
  } catch {
    // На Windows и Mac прав Linux у папки нет — там это не нужно.
  }
}

function readFiles(dir) {
  if (!existsSync(dir)) return {};
  return Object.fromEntries(readdirSync(dir).sort().map((name) => [name, readFileSync(`${dir}/${name}`, "utf8")]));
}

/** Файлы сервера: каждая следующая версия заменяет файлы предыдущей. */
const readVersion = (layers) => Object.assign({}, ...layers.map((layer) => readFiles(`${VERSIONS}/${layer}`)));

const same = (a, b) => {
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => a[name]?.replaceAll("\r\n", "\n") === b[name]);
};

/** Кладёт версию в workspace/server/src. changed — поменялись ли файлы, saved — папка, куда ушёл код ученика. */
export function putServerCode(workspace, layers) {
  const root = `${workspace}/server`;
  const src = `${root}/src`;
  const wanted = readVersion(layers);
  const mine = readFiles(src);
  if (same(mine, wanted)) return { changed: false, saved: null };

  let saved = null;
  const references = [...checkpoints.values()].filter(({ server }) => server.length > 0).map(({ server }) => readVersion(server));
  if (Object.keys(mine).length > 0 && !references.some((reference) => same(mine, reference))) {
    saved = `server-${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}`;
    cpSync(src, `${workspace}/${saved}`, { recursive: true });
    for (const name of ["", ...Object.keys(mine)]) giveToOwner(`${workspace}/${saved}/${name}`, workspace);
  }

  mkdirSync(src, { recursive: true });
  for (const dir of [root, src]) giveToOwner(dir, workspace);
  for (const name of Object.keys(mine)) if (!(name in wanted)) rmSync(`${src}/${name}`);
  for (const [name, text] of Object.entries(wanted)) {
    if (mine[name] === text) continue;
    writeFileSync(`${src}/${name}`, text);
    giveToOwner(`${src}/${name}`, workspace);
  }
  return { changed: true, saved };
}

/** Последняя строка объявления, которое начинается в строке from: без отступа и с концом «;» или «}». */
function endOf(lines, from) {
  let i = from;
  while (i < lines.length && !/^(?!\s).*[;}]$/.test(lines[i])) i += 1;
  return i;
}

/** Объявление верхнего уровня (const, function): заменяет одноимённое или встаёт перед контроллером. */
function putDeclaration(code, name, text) {
  const lines = code.trimEnd().split("\n");
  const old = lines.findIndex((line) => new RegExp(`^(export )?(async )?(const|let|function) ${name}\\b`).test(line));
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
  const old = new RegExp(`(?: {2}@\\w+\\([^\\n]*\\)\\n)+ {2}async ${name}\\([\\s\\S]*?\\n {2}\\}\\n`);
  const end = code.lastIndexOf("}");
  return old.test(code) ? code.replace(old, () => method) : `${code.slice(0, end)}\n${method}${code.slice(end)}`;
}

/**
 * Подставляет эталон в код сервера. В эталоне может быть несколько частей через пустую строку: методы контроллера и
 * объявления верхнего уровня. Строка «// bookings.ts» говорит, что дальше — другой файл. Нужно самопроверке.
 * Ответов может быть несколько, они ложатся по очереди: чужой вариант — поверх эталона, а не поверх прошлого варианта.
 */
export function putSolution(workspace, file, ...solutions) {
  const pathOf = (name) => `${workspace}/server/src/${name}`;
  const files = new Map();
  for (const solution of solutions) {
    let path = pathOf(file);
    for (const part of solution.trim().split(/\n\n(?=\S)/)) {
      const [, other, text] = /^(?:\/\/ (\w+\.ts)\n)?([\s\S]*)$/.exec(part);
      if (other) path = pathOf(other);
      const code = files.get(path) ?? readFileSync(path, "utf8");
      const declaration = /^(?:export )?(?:async )?(?:const|let|function) (\w+)/m.exec(text);
      const method = /^async (\w+)\(/m.exec(text);
      files.set(path, declaration ? putDeclaration(code, declaration[1], text) : putMethod(code, method[1], text));
    }
  }
  // Каждый файл пишем один раз: сервер перезапускается на любую запись.
  for (const [path, code] of files) writeFileSync(path, code);
}
