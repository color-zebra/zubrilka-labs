// Команда heap: снимок кучи для Chrome и короткая разница двух последних снимков для терминала.
import { createWriteStream, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { finished } from "node:stream/promises";
import { giveToOwner, makeDir, SRC } from "./code.mjs";
import { withDebugger } from "./debugger.mjs";
import { Stop, WORKSPACE } from "./world.mjs";

/** Куча больше этой, МБ, — снимок может не поместиться в память контейнера. Как снят предел — в README, «Предел команды heap». */
export const HEAP_LIMIT = Number(process.env.LAB_HEAP_LIMIT ?? 60);
const DIR = `${WORKSPACE}/heaps`;
const LIST = `${DIR}/list.json`;
const readList = () => (existsSync(LIST) ? JSON.parse(readFileSync(LIST, "utf8")).filter(({ file }) => existsSync(`${DIR}/${file}`)) : []);

export async function takeSnapshot() {
  return withDebugger(async (debug) => {
    const mb = await debug.heap();
    if (mb > HEAP_LIMIT) {
      throw new Stop(
        `Куча сервера выросла до ${Math.round(mb)} МБ. Снимок требует памяти в несколько раз больше самой кучи и может не поместиться в 640 МБ,\n` +
        "тогда система убьёт сервер. Верните сервер к началу урока и дайте нагрузки поменьше:\n" +
        "  docker compose run --rm lab reset\n  docker compose run --rm lab load робот",
      );
    }
    makeDir(DIR);
    const list = readList();
    const number = 1 + Math.max(0, ...list.map((item) => item.number));
    const file = `${number}.heapsnapshot`;
    const out = createWriteStream(`${DIR}/${file}`);
    await debug.snapshot((chunk) => out.write(chunk));
    out.end();
    await finished(out);
    giveToOwner(`${DIR}/${file}`);
    // Номера объектов сохраняются, пока жив процесс. По времени рождения видно, один ли сервер на двух снимках.
    const born = await debug.evaluate("performance.timeOrigin");
    writeFileSync(LIST, JSON.stringify([...list, { number, file, born, mb }]));
    giveToOwner(LIST);
    return { number, file, mb };
  });
}

/** Снимок кучи: узлы, рёбра и строки лежат длинными массивами чисел. */
export class Snapshot {
  constructor(path) {
    const { snapshot, nodes, edges, strings } = JSON.parse(readFileSync(path, "utf8"));
    const { node_fields: fields, node_types: [types], edge_fields: edgeFields, edge_types: [edgeTypes] } = snapshot.meta;
    Object.assign(this, { nodes, edges, strings, types, edgeTypes });
    this.size = fields.length;
    this.at = Object.fromEntries(fields.map((name, i) => [name, i]));
    this.edgeSize = edgeFields.length;
  }

  name = (node) => this.strings[this.nodes[node + this.at.name]];
  type = (node) => this.types[this.nodes[node + this.at.type]];
  id = (node) => this.nodes[node + this.at.id];

  * all() {
    for (let node = 0; node < this.nodes.length; node += this.size) yield node;
  }

  /** Кто кого держит: для каждого узла — узел, через который до него ближе всего от корня, и имя этой связи. */
  holders() {
    const count = this.nodes.length / this.size;
    const first = new Uint32Array(count + 1);
    for (let i = 0; i < count; i += 1) first[i + 1] = first[i] + this.nodes[i * this.size + this.at.edge_count] * this.edgeSize;
    const parent = new Int32Array(count).fill(-1);
    const via = new Int32Array(count).fill(-1);
    const queue = [0];
    parent[0] = 0;
    for (let head = 0; head < queue.length; head += 1) {
      const from = queue[head];
      for (let edge = first[from]; edge < first[from + 1]; edge += this.edgeSize) {
        const type = this.edgeTypes[this.edges[edge]];
        if (type === "weak") continue;
        const to = this.edges[edge + 2] / this.size;
        if (parent[to] >= 0) continue;
        parent[to] = from;
        via[to] = edge;
        queue.push(to);
      }
    }
    return { parent, via };
  }
}

/** Служебные записи движка — не объекты сервера: искать по ним нечего. */
const isObject = (snapshot, node) => snapshot.type(node) === "object" && !/^(system \/|\(|Object$|Array$|Function$)/.test(snapshot.name(node)) && snapshot.name(node) !== "";

export function compare(before, after) {
  const old = new Set();
  const count = new Map();
  const row = (name) => count.get(name) ?? count.set(name, { name, added: 0, removed: 0, total: 0, examples: [] }).get(name);
  for (const node of before.all()) {
    if (!isObject(before, node)) continue;
    old.add(before.id(node));
    row(before.name(node)).removed += 1;
  }
  for (const node of after.all()) {
    if (!isObject(after, node)) continue;
    const item = row(after.name(node));
    item.total += 1;
    if (old.has(after.id(node))) item.removed -= 1;
    else {
      item.added += 1;
      if (item.examples.length < 50) item.examples.push(node);
    }
  }
  return [...count.values()].map((item) => ({ ...item, grown: item.added - item.removed })).filter(({ grown }) => grown > 0).sort((a, b) => b.grown - a.grown);
}

/** Цепочка от объекта к тому, кто его держит. Безымянные звенья движка пропускаем. */
export function chain(snapshot, { parent, via }, node) {
  const links = [];
  for (let i = node / snapshot.size; parent[i] !== i && parent[i] >= 0; i = parent[i]) {
    const edge = via[i];
    const type = snapshot.edgeTypes[snapshot.edges[edge]];
    const holder = snapshot.name(parent[i] * snapshot.size);
    const label = type === "element" || type === "hidden" ? null : snapshot.strings[snapshot.edges[edge + 1]];
    links.push({ type, label, holder });
  }
  return links;
}

const print = (links) => {
  const words = [];
  for (const { type, label, holder } of links) {
    if (type === "context") words.push(`переменная ${label}`);
    else if (type === "property" && /^(<symbol|global \()/.test(holder)) continue;
    else if (type === "property" && label.startsWith("_idle")) words.push("список таймеров Node");
    else if (type === "property") words.push(label.startsWith("<symbol") ? holder || "объект" : `${holder || "объект"}.${label}`);
    else if (type === "element" && /^(Array|Set|Map)$/.test(holder)) words.push(holder);
    if (words.length >= 6) break;
  }
  return words.filter((word, i) => word !== words[i - 1]).join(" ← ");
};

/** Самая частая цепочка среди нескольких новых объектов: один случайный мог попасться нетипичный. */
function usualChain(snapshot, holders, examples) {
  const chains = Map.groupBy(examples.map((node) => print(chain(snapshot, holders, node))).filter(Boolean), (text) => text);
  return [...chains].sort((a, b) => b[1].length - a[1].length)[0]?.[0] ?? "движок";
}

/** Имена классов из кода сервера: их объекты показываем первыми. */
const ownClasses = () =>
  new Set(readdirSync(SRC).flatMap((name) => [...readFileSync(`${SRC}/${name}`, "utf8").matchAll(/^(?:export )?class (\w+)/gm)].map(([, own]) => own)));

function show() {
  const list = readList();
  if (list.length < 2) throw new Stop(`Для сравнения нужны два снимка, а сейчас ${list.length}. Снять снимок: docker compose run --rm lab heap`);
  const [first, second] = list.slice(-2);
  if (first.born !== second.born) throw new Stop(`Между снимками ${first.number} и ${second.number} сервер перезапускался, сравнивать нечего. Снимите два снимка подряд, а между ними дайте нагрузку.`);
  const before = new Snapshot(`${DIR}/${first.file}`);
  const after = new Snapshot(`${DIR}/${second.file}`);
  console.log(`Снимок ${second.number} против снимка ${first.number}: куча ${first.mb.toFixed(1)} → ${second.mb.toFixed(1)} МБ.\n`);
  const own = ownClasses();
  const all = compare(before, after);
  const rows = [...all.filter(({ name }) => own.has(name)), ...all.filter(({ name }) => !own.has(name)).slice(0, 8)];
  if (rows.length === 0) return console.log("Объектов не прибавилось.");
  const holders = after.holders();
  console.log("прибавилось | всего | объект");
  for (const { name, grown, total } of rows) console.log(`${String(grown).padStart(11)} | ${String(total).padStart(5)} | ${name}${own.has(name) ? " (класс из кода сервера)" : ""}`);
  console.log("\nКто держит новые объекты. Стрелка ведёт от объекта к тому, кто на него ссылается:");
  for (const { name, examples } of rows) if (examples.length > 0) console.log(`  ${name} ← ${usualChain(after, holders, examples)}`);
}

export async function heap(action) {
  if (action === "сравнить") return show();
  if (action === "очистить") {
    for (const { file } of readList()) rmSync(`${DIR}/${file}`);
    rmSync(LIST, { force: true });
    return console.log("Снимки удалены.");
  }
  if (action) throw new Stop(`Команды heap ${action} нет. Есть: heap — снять снимок, heap сравнить — разница двух последних, heap очистить.`);
  const { file, number, mb } = await takeSnapshot();
  console.log(`Снимок ${number} готов: workspace/heaps/${file}. Куча сервера — ${mb.toFixed(1)} МБ.`);
}
