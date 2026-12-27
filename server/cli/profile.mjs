// Команда profile: записывает, чем занят поток сервера. Файл — для Chrome, пять строк — для терминала.
import { writeFileSync } from "node:fs";
import { SourceMap } from "node:module";
import { freshServer } from "./check.mjs";
import { giveToOwner, makeDir } from "./code.mjs";
import { withDebugger } from "./debugger.mjs";
import { keeper } from "./http.mjs";
import { runVisitors, scenario } from "./load.mjs";
import { sleep, Stop, WORKSPACE } from "./world.mjs";

const stamp = () => new Date().toISOString().slice(11, 19).replaceAll(":", "-");

/** Место в собранном коде → место в исходнике ученика. */
async function toSource(url, line, column, maps) {
  const file = url.split("/").at(-1);
  if (!maps.has(file)) {
    const map = await keeper(`GET /map?file=${file}`);
    maps.set(file, map ? new SourceMap(map) : null);
  }
  const entry = maps.get(file)?.findEntry(line, column);
  return entry?.originalSource ? { file: entry.originalSource.split("/").at(-1), line: entry.originalLine + 1 } : { file, line: line + 1 };
}

const ownUrl = (url) => url.startsWith("file:///dist/");

/**
 * Время каждой функции ученика. Время встроенных функций и пакетов отходит той функции ученика, которая их позвала: искать ему всё
 * равно в своём коде. Рядом пишем, что именно она звала.
 */
export async function summarize({ nodes, samples, timeDeltas }) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  for (const node of nodes) for (const child of node.children ?? []) byId.get(child).parent = node;
  const own = new Map();
  for (const [i, id] of samples.entries()) own.set(id, (own.get(id) ?? 0) + timeDeltas[i] / 1000);
  const total = timeDeltas.reduce((sum, delta) => sum + delta, 0) / 1000;
  const rows = new Map();
  const maps = new Map();
  let idle = 0;
  for (const [id, ms] of own) {
    const leaf = byId.get(id);
    if (leaf.callFrame.functionName === "(idle)") {
      idle += ms;
      continue;
    }
    let node = leaf;
    let called = null;
    while (node && !ownUrl(node.callFrame.url)) [called, node] = [node, node.parent];
    let key;
    if (node) {
      const { functionName, url, lineNumber, columnNumber } = node.callFrame;
      const place = await toSource(url, lineNumber, columnNumber, maps);
      key = `${functionName || "(без имени)"}, ${place.file}, строка ${place.line}`;
    } else key = leaf.callFrame.functionName === "(garbage collector)" ? "уборка мусора" : "сам Node и пакеты";
    const row = rows.get(key) ?? { key, ms: 0, inside: new Map() };
    row.ms += ms;
    if (node && called) {
      const name = called.callFrame.functionName || "(без имени)";
      row.inside.set(name, (row.inside.get(name) ?? 0) + ms);
    }
    rows.set(key, row);
  }
  return { total, idle, rows: [...rows.values()].sort((a, b) => b.ms - a.ms) };
}

export async function profile(what) {
  const number = Number(what ?? 10);
  const chosen = Number.isNaN(number) ? scenario(what) : null;
  if (chosen?.run) throw new Stop("С этой нагрузкой профиль не снять. Возьмите обычную или день.");
  if (!chosen && !(number >= 1 && number <= 60)) throw new Stop("Сколько секунд записывать? От 1 до 60.");
  if (chosen?.fresh) await freshServer();
  console.log(chosen ? `Даю нагрузку «${what}» и записываю, чем занят поток сервера: ${chosen.seconds} секунд.` : `Записываю, чем занят поток сервера: ${number} секунд.`);
  const result = await withDebugger((debug) => debug.profile(() => (chosen ? runVisitors(chosen, false) : sleep(number * 1000))));
  const dir = `${WORKSPACE}/profiles`;
  makeDir(dir);
  const name = `${stamp()}.cpuprofile`;
  writeFileSync(`${dir}/${name}`, JSON.stringify(result));
  giveToOwner(`${dir}/${name}`);
  const { total, idle, rows } = await summarize(result);
  console.log(`\nПоток был занят ${Math.round(100 - (idle / total) * 100)}% времени. Дольше всего работали:\n`);
  for (const { key, ms, inside } of rows.slice(0, 5)) {
    const [inner] = [...inside].sort((a, b) => b[1] - a[1]);
    console.log(`${String(Math.round(ms)).padStart(7)} мс  ${key}${inner && inner[1] > ms / 2 ? ` — почти всё ушло на вызов ${inner[0]}` : ""}`);
  }
  console.log(`\nДля Chrome: workspace/profiles/${name}`);
}
