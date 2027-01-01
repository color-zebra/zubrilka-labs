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

/** Как подписан код в уроке, если эталон лежит в файле с таким расширением. */
const LANGUAGES = { sql: "sql", sh: "bash", ts: "ts", js: "js", mjs: "js", redis: "text", py: "python", diff: "text" };

/** Текст каждого спойлера «Решение», по порядку заданий. */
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
      return lines.join("\n");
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
  for (const [i, text] of inLesson.entries()) {
    const type = Object.keys(LANGUAGES).find((type) => existsSync(join(dir, `${i + 1}.${type}`)));
    // Первый блок нужного языка: перед ним может стоять вывод базы.
    const code = new RegExp("```" + LANGUAGES[type] + "\\n([\\s\\S]*?)\\n```").exec(text)?.[1];
    if (type && readFileSync(join(dir, `${i + 1}.${type}`), "utf8").trim() === code?.trim()) continue;
    failures += 1;
    console.log(`${name}, задание ${i + 1}: решение в уроке и эталон различаются`);
  }
}
console.log(failures ? `\nРасхождений: ${failures}` : `Уроков ${lessons.length}, все решения совпадают с эталонами.`);
process.exitCode = failures ? 1 : 0;
