// Самопроверка лаборатории для авторов и CI. Работает на своей базе, своём сервере и своих чужих сервисах.
// Для каждого задания: код начала урока не проходит, эталон проходит, другие верные ответы проходят, неверные — нет.
// Чужие ответы лежат в самих заданиях, right и wrong: это swap(…), эталон с заменой, или готовый текст.
// selftest 1 — весь первый практикум, 1-3 — один урок, 1-3 2 10 — одно задание, каждый ответ десять раз подряд.
import { checkTask, loadLesson, solutionFile } from "./check.mjs";
import { lessons, putCode, putSolution } from "./code.mjs";
import { keeper } from "./http.mjs";
import { changedSums } from "./sums.mjs";
import { readFileSync } from "node:fs";

/** LAB_PART=2/3 — вторая треть вариантов: так одно долгое задание делят между местами. Эталон проверяют все. */
const [part, parts] = (process.env.LAB_PART ?? "1/1").split("/").map(Number);
const mine = (_, i) => i % parts === part - 1;

const textOf = (answer, solution) => (typeof answer === "function" ? answer(solution) : answer);
const readSolution = (lesson, number) => readFileSync(solutionFile(lesson, number), "utf8");

export async function selftest(only, onlyTask, times) {
  const began = Date.now();
  let done = 0;
  let failures = 0;
  function report(ok, what, details = []) {
    done += 1;
    if (!ok) failures += 1;
    console.log(`${ok ? "OK  " : "ПЛОХО"} ${what}${ok ? "" : `\n${details.join("\n")}`}`);
  }

  if (!only || only === "1") {
    const changed = changedSums();
    report(changed.length === 0, "код уроков 1-* собирается в то же, что и прежде", [
      `  Уроки ${changed.join(", ")} собрались иначе. На этой сборке стоит стенд расследований, server/investigations.`,
      "  Так и задумано (например, новая версия TypeScript)? Поднимите стенд, проверьте его и запишите новые отпечатки в cli/build.sums: lab selftest отпечатки.",
    ]);
  }

  for (const lesson of lessons.filter((name) => !only || name === only || name.startsWith(`${only}-`))) {
    const { tasks, finale } = await loadLesson(lesson);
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
        return hits === times;
      };
      await run(false, "код начала урока отклонён", () => put(index));
      // Варианты — это эталон с заменой: не принят он сам, и проверять их незачем.
      if (!(await run(true, "эталон принят", () => put(index, solutions[index])))) continue;
      for (const [i, answer] of [...(task.right ?? []).entries()].filter(mine)) await run(true, `другой верный ответ принят (${i + 1})`, () => put(index, solutions[index], textOf(answer, solutions[index])));
      for (const [i, answer] of [...(task.wrong ?? []).entries()].filter(mine)) await run(false, `неверный ответ отклонён (${i + 1})`, () => put(index, solutions[index], textOf(answer, solutions[index])));
      if (task.wrong?.length) await run(true, "эталон принят и сразу после неверных ответов", () => put(index, solutions[index]));
    }
    if (!onlyTask) {
      put(tasks.length - 1, solutions.at(-1));
      for (const [index, task] of tasks.entries()) {
        const problems = await checkTask(lesson, task);
        report(problems.length === 0, `${lesson}, задание ${index + 1}: держится до конца урока`, problems);
      }
      if (finale) {
        const problems = await checkTask(lesson, { probe: finale });
        report(problems.length === 0, `${lesson}: день в конце практикума сошёлся`, problems);
      }
    }
  }
  console.log(`\nПроверок ${done}, ошибок ${failures}, минут ${((Date.now() - began) / 60_000).toFixed(1)}.`);
  return failures === 0;
}
