// Складывает снятое в папку дела сжатым. Дело само говорит, что ему нужно: программа замены называет файлы, когда их читает,
// а её список keep — какие строки больших файлов оставить. Строки не меняются, порядок тоже.
//   node capture/pack.mjs wrong-refund <папка прогона>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

const [name, from] = process.argv.slice(2);
const dir = join(dirname(fileURLToPath(import.meta.url)), "../..", name);
const source = (file) => readFileSync(join(from, file), "utf8");
const { default: derive, keep = {} } = await import(pathToFileURL(join(dir, "derive.mjs")).href);

const texts = new Map();
let ids;
const read = (file) => {
  if (!texts.has(file)) {
    ids ??= new Set(source("bookings.jsonl").match(/"id":\d+/g).map((id) => id.slice(5)));
    const text = source(file);
    texts.set(file, keep[file] ? `${text.split("\n").filter((line) => line && keep[file](line, ids)).join("\n")}\n` : text);
  }
  return texts.get(file);
};
derive({ read });
for (const file of ["machine.txt", "machine-after.txt"]) read(file);

let total = 0;
for (const [file, text] of texts) {
  const target = join(dir, "raw", `${file}.gz`);
  const packed = gzipSync(text, { level: 9 });
  total += packed.length;
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, packed);
}
console.log(`${name}: файлов ${texts.size}, ${(total / 1024).toFixed(0)} КБ`);
