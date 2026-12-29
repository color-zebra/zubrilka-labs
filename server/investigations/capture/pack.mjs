// Складывает снятое в папку дела: только файлы, которые читает программа замены, и сведения о машине, сжатыми.
//   node capture/pack.mjs photos-crawl <папка со снятым> photos-today photos-yesterday
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { hideOthers } from "./machine.mjs";

const [name, from, today, yesterday] = process.argv.slice(2);
const dir = join(dirname(fileURLToPath(import.meta.url)), "..", name);
const runs = { today, yesterday };
const source = (file) => {
  const [day, rest] = file.split("/");
  return readFileSync(join(from, runs[day], rest), "utf8");
};
const used = new Set();
const { default: derive } = await import(pathToFileURL(join(dir, "derive.mjs")).href);
derive({ read: (file) => (used.add(file), source(file)) });

let total = 0;
const save = (file, text) => {
  const target = join(dir, "raw", `${file}.gz`);
  const packed = gzipSync(text, { level: 9 });
  total += packed.length;
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, packed);
};
for (const file of used) save(file, source(file));
for (const day of Object.keys(runs)) {
  for (const file of ["machine.txt", "machine-after.txt"]) {
    const [first, ...rest] = source(`${day}/${file}`).split("\n");
    save(`${day}/${file}`, `${first}\n${hideOthers(rest.join("\n"))}`);
  }
}
console.log(`${name}: файлов ${used.size + 4}, ${(total / 1024).toFixed(0)} КБ`);
