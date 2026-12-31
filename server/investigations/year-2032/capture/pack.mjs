// Складывает снятое в папку дела сжатым. Дело само говорит, что ему нужно: программа замены называет файлы, когда их читает,
// а её список keep — какие строки больших файлов оставить. Строки не меняются, порядок тоже.
//   node capture/pack.mjs still-approves <папка прогона>
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

const [name, folder] = process.argv.slice(2);
const dir = join(dirname(fileURLToPath(import.meta.url)), "../..", name);
const { default: derive, keep = {} } = await import(pathToFileURL(join(dir, "derive.mjs")).href);

const texts = new Map();
const read = (file) => {
  if (!texts.has(file)) {
    const text = readFileSync(join(folder, file), "utf8");
    texts.set(file, keep[file] ? `${text.split("\n").filter((line) => line && keep[file](line)).join("\n")}\n` : text);
  }
  return texts.get(file);
};
derive({ read });
// Дела, где скорость ни при чём, снимают без записи о том, чем была занята машина.
for (const file of ["machine.txt", "machine-after.txt"]) if (existsSync(join(folder, file))) read(file);

let total = 0;
for (const [file, text] of texts) {
  const target = join(dir, "raw", `${file}.gz`);
  const packed = gzipSync(text, { level: 9 });
  total += packed.length;
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, packed);
}
console.log(`${name}: файлов ${texts.size}, ${(total / 1024).toFixed(0)} КБ`);
