// Для авторов: решения в спойлерах урока должны слово в слово совпадать с эталонами лаборатории.
// node tools/compare-solutions.mjs <курс-практикум.yaml> <номер практикума> [папка темы, по умолчанию db]
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const [courseFile, practicum, topic = "db"] = process.argv.slice(2);
if (!courseFile || !practicum) {
  console.error("Нужны файл курса и номер практикума: node tools/compare-solutions.mjs курс.yaml 1");
  process.exit(2);
}
const lessonsDir = join(dirname(fileURLToPath(import.meta.url)), "..", topic, "lessons");

const course = readFileSync(courseFile, "utf8").replaceAll("\r\n", "\n").split("\nquestions:")[0];
const lessons = course.split(/^ {2}- id: /m).slice(1);

/** Первый блок кода в каждом спойлере «Решение», по порядку заданий. */
function readSolutions(lesson) {
  return lesson
    .split(/^ *> \[!spoiler\] Решение *$/m)
    .slice(1)
    .map((part) => {
      const lines = [];
      for (const line of part.split("\n").slice(1)) {
        const quoted = /^ *>( ?)(.*)$/.exec(line);
        if (!quoted) break;
        lines.push(quoted[2]);
      }
      return /```(?:sql|ts)\n([\s\S]*?)\n```/.exec(lines.join("\n"))?.[1] ?? "";
    });
}

let failures = 0;
for (const [index, lesson] of lessons.entries()) {
  const name = `${practicum}-${index + 1}`;
  const dir = join(lessonsDir, name, "solutions");
  const inLesson = readSolutions(lesson);
  const inLab = existsSync(dir) ? readdirSync(dir).length : 0;
  if (inLesson.length !== inLab) {
    failures += 1;
    console.log(`${name}: решений в уроке ${inLesson.length}, в лаборатории ${inLab}`);
  }
  for (const [i, sql] of inLesson.entries()) {
    const file = ["sql", "ts"].map((type) => join(dir, `${i + 1}.${type}`)).find(existsSync);
    if (file && readFileSync(file, "utf8").trim() === sql.trim()) continue;
    failures += 1;
    console.log(`${name}, задание ${i + 1}: решение в уроке и эталон различаются`);
  }
}
console.log(failures ? `\nРасхождений: ${failures}` : `Уроков ${lessons.length}, все решения совпадают с эталонами.`);
process.exitCode = failures ? 1 : 0;
