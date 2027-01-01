// Для авторов: у каждой правки в уроках находится своё место в файле. Кластер не нужен: LAB_TOURS=/tmp/dry node cli/dry.mjs на ноутбуке.
import { lessons, loadLesson, readSolution } from "./check.mjs";
import { edit } from "./edit.mjs";
import { layOut } from "./folder.mjs";
import { mkdirSync } from "node:fs";
import { TOURS } from "./world.mjs";

mkdirSync(TOURS, { recursive: true });
let bad = 0;
for (const lesson of lessons) {
  const { tasks, together = [] } = await loadLesson(lesson);
  for (const [index, task] of tasks.entries()) {
    const answers = [{ name: "эталон", edit: readSolution(lesson, index + 1) }, ...(task.wrong ?? []), ...(task.right ?? [])];
    for (const { name, edit: text = "" } of answers) {
      layOut(lesson, { keep: false });
      try {
        for (let i = 0; i < index; i += 1) edit(readSolution(lesson, i + 1));
        edit(text);
      } catch (error) {
        bad += 1;
        console.log(`${lesson}, задание ${index + 1}, ${name}: ${error.message}`);
      }
    }
  }
  for (const { name, solved, edit: text = "" } of together) {
    layOut(lesson, { keep: false });
    try {
      solved.forEach((number) => edit(readSolution(lesson, number)));
      edit(text);
    } catch (error) {
      bad += 1;
      console.log(`${lesson}, ${name}: ${error.message}`);
    }
  }
}
console.log(bad ? `Не нашли места: ${bad}` : "Все правки ложатся на свои места.");
process.exitCode = bad ? 1 : 0;
