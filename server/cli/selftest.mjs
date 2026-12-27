// Самопроверка лаборатории для авторов и CI. Работает на своей базе, своём сервере и своих чужих сервисах.
// Для каждого задания: код начала урока не проходит, эталон проходит, другие верные ответы проходят, неверные — нет.
// Чужие ответы лежат в самих заданиях, right и wrong: это swap(…), эталон с заменой, или готовый текст.
// selftest 1-3 2 10 — одно задание, каждый ответ десять раз подряд.
import { checkTask, loadLesson, solutionFile } from "./check.mjs";
import { lessons, putCode, putSolution } from "./code.mjs";
import { keeper } from "./http.mjs";
import { readFileSync } from "node:fs";

const textOf = (answer, solution) => (typeof answer === "function" ? answer(solution) : answer);
const readSolution = (lesson, number) => readFileSync(solutionFile(lesson, number), "utf8");

export async function selftest(onlyLesson, onlyTask, times) {
  const began = Date.now();
  let done = 0;
  let failures = 0;
  function report(ok, what, details = []) {
    done += 1;
    if (!ok) failures += 1;
    console.log(`${ok ? "OK  " : "ПЛОХО"} ${what}${ok ? "" : `\n${details.join("\n")}`}`);
  }

  for (const lesson of onlyLesson ? [onlyLesson] : lessons) {
    const { tasks } = await loadLesson(lesson);
    const solutions = tasks.map((_, index) => readSolution(lesson, index + 1));
    /** Код ученика, который верно сделал прошлые задания, а в этом написал answers. */
    const put = (index, ...answers) => {
      putCode(lesson);
      for (let i = 0; i < index; i += 1) putSolution(tasks[i].file, solutions[i]);
      if (answers.length > 0) putSolution(tasks[index].file, ...answers);
    };
    for (const [index, task] of tasks.entries()) {
      if (onlyTask && onlyTask !== index + 1) continue;
      const name = `${lesson}, задание ${index + 1}`;
      const run = async (wanted, what, prepare) => {
        let hits = 0;
        const said = [];
        for (let i = 0; i < times; i += 1) {
          prepare();
          const problems = await checkTask(lesson, task).catch((error) => [`  Проверка сломалась: ${error.stack}`]);
          const { status } = await keeper("GET /state");
          if (wanted && status !== "running") problems.push(`  После проверки сервер остался неработающим: ${status}.`);
          if ((problems.length === 0) === wanted && !problems.some((line) => line.includes("Проверка сломалась"))) hits += 1;
          if (problems.length > 0) said.push(problems.join("\n"));
        }
        const unique = [...new Set(said)];
        report(hits === times, `${name}: ${what}${times > 1 ? ` — ${hits} из ${times}` : ""}`, unique.length > 0 ? unique : ["  Проверка сказала «Верно»."]);
        if (process.env.LAB_VERBOSE && hits === times && unique.length > 0) console.log(unique[0]);
      };
      await run(false, "код начала урока отклонён", () => put(index));
      await run(true, "эталон принят", () => put(index, solutions[index]));
      for (const [i, answer] of (task.right ?? []).entries()) await run(true, `другой верный ответ принят (${i + 1})`, () => put(index, solutions[index], textOf(answer, solutions[index])));
      for (const [i, answer] of (task.wrong ?? []).entries()) await run(false, `неверный ответ отклонён (${i + 1})`, () => put(index, solutions[index], textOf(answer, solutions[index])));
    }
    if (!onlyTask) {
      put(tasks.length - 1, solutions.at(-1));
      for (const [index, task] of tasks.entries()) {
        const problems = await checkTask(lesson, task);
        report(problems.length === 0, `${lesson}, задание ${index + 1}: держится до конца урока`, problems);
      }
    }
  }
  console.log(`\nПроверок ${done}, ошибок ${failures}, минут ${((Date.now() - began) / 60_000).toFixed(1)}.`);
  return failures === 0;
}
