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

/** Подставляет метод из эталона вместо одноимённого в коде сервера, а нового метода — в конец класса. Нужно самопроверке. */
export function putSolution(workspace, file, solution) {
  const path = `${workspace}/server/src/${file}`;
  const code = readFileSync(path, "utf8");
  const [, name] = /^async (\w+)\(/m.exec(solution);
  const method = `${solution.trimEnd().split("\n").map((line) => line && `  ${line}`).join("\n")}\n`;
  const old = new RegExp(`(?: {2}@\\w+\\([^\\n]*\\)\\n)+ {2}async ${name}\\([\\s\\S]*?\\n {2}\\}\\n`);
  const end = code.lastIndexOf("}");
  writeFileSync(path, old.test(code) ? code.replace(old, () => method) : `${code.slice(0, end)}\n${method}${code.slice(end)}`);
}
