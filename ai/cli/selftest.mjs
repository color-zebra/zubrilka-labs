// Самопроверка для авторов и CI. Для каждого задания: код начала урока не проходит, эталон и другие верные ответы проходят, неверные — нет.
// Модель не нужна, работу ученика не трогает. selftest 1-2 — один урок, 1-2 3 10 — одно задание, каждый ответ десять раз.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { checkTask } from "./check.mjs";
import { lessonCode, lessons, loadLesson, putSolution, readSolution, writeFiles } from "./code.mjs";

/** Чужие ответы: right и wrong в lesson.mjs — это swap([было, стало], …) по эталону или готовый текст. */
const textOf = (answer, solution) => (typeof answer === "function" ? answer(solution) : answer);

function checkTypes(files) {
  const dir = mkdtempSync("/tmp/types-");
  writeFiles(dir, files);
  writeFileSync(`${dir}/tsconfig.json`, JSON.stringify({
    compilerOptions: { strict: true, noEmit: true, target: "esnext", module: "nodenext", allowImportingTsExtensions: true, erasableSyntaxOnly: true, skipLibCheck: true, types: ["node"], typeRoots: ["/node_modules/@types"] },
    include: ["src"],
  }));
  const { stdout, status } = spawnSync("node", ["/node_modules/typescript/bin/tsc", "-p", dir], { encoding: "utf8" });
  rmSync(dir, { recursive: true });
  return status === 0 ? [] : stdout.trim().split("\n");
}

export async function selftest(only, onlyTask, times) {
  const began = Date.now();
  const jobs = [];
  for (const lesson of lessons.filter((name) => !only || name === only)) {
    const { tasks, wiring = [] } = await loadLesson(lesson);
    const finished = await lessonCode(lesson, tasks.length);
    if (!onlyTask) jobs.push({ name: `${lesson}: типы в коде начала`, run: async () => checkTypes(await lessonCode(lesson)) }, { name: `${lesson}: типы в эталонах`, run: async () => checkTypes(finished) });
    if (!onlyTask) for (const scene of wiring) jobs.push({ name: `${lesson}, готовый код: ${scene.name}`, times, run: () => checkTask(scene, finished) });
    for (const [index, task] of tasks.entries()) {
      if (onlyTask && onlyTask !== index + 1) continue;
      const name = `${lesson}, задание ${index + 1}`;
      const solution = readSolution(lesson, index + 1);
      const before = await lessonCode(lesson, index);
      const solved = await lessonCode(lesson, index + 1);
      const variant = (answer) => putSolution(solved, task.file, textOf(answer, solution));
      const add = (wanted, what, files) => jobs.push({ name: `${name}: ${what}`, wanted, times, run: () => checkTask(task, files) });
      add(false, "код начала отклонён", before);
      add(true, "эталон принят", solved);
      add(true, "эталон держится до конца урока", finished);
      for (const [i, answer] of (task.right ?? []).entries()) add(true, `другой верный ответ принят (${i + 1})`, variant(answer));
      for (const [i, answer] of (task.wrong ?? []).entries()) {
        add(false, `неверный ответ отклонён (${i + 1})`, variant(answer));
        // Человек проверяет урок и целиком, когда решены все задания: соседний код не должен прикрыть ошибку.
        if (index + 1 < tasks.length) add(false, `неверный ответ отклонён в конце урока (${i + 1})`, putSolution(finished, task.file, textOf(answer, solution)));
      }
    }
  }
  // Ученик возвращается к старым урокам с кодом последнего: их проверки должны проходить и на нём.
  if (!only) {
    const last = lessons.at(-1);
    const all = await lessonCode(last, (await loadLesson(last)).tasks.length);
    // Урок 1-1 — исключение: в 1-6 объявления разбирают уже две модели, и ответ сервера другой. Ученику об этом скажет lab check.
    for (const lesson of lessons.slice(1, -1)) {
      const { tasks, wiring = [] } = await loadLesson(lesson);
      for (const [i, task] of tasks.entries()) jobs.push({ name: `${lesson}, задание ${i + 1}: проходит с кодом урока ${last}`, times, run: () => checkTask(task, all) });
      for (const scene of wiring) jobs.push({ name: `${lesson}, готовый код с уроком ${last}: ${scene.name}`, times, run: () => checkTask(scene, all) });
    }
  }
  // Миры друг от друга не зависят, поэтому идут по несколько сразу. Больше процессора — больше сразу, но не жадничаем.
  let failures = 0;
  const queue = [...jobs];
  async function worker() {
    for (let job = queue.shift(); job; job = queue.shift()) {
      let hits = 0;
      const said = new Set();
      for (let i = 0; i < (job.times ?? 1); i += 1) {
        const problems = await job.run().catch((error) => [`Проверка сломалась: ${error.stack}`]);
        if ((problems.length === 0) === (job.wanted ?? true) && !problems.some((line) => line.includes("Проверка сломалась"))) hits += 1;
        if (problems.length > 0) said.add(problems.join("\n"));
      }
      const ok = hits === (job.times ?? 1);
      if (!ok) failures += 1;
      const details = [...said].map((text) => text.replace(/^/gm, "    ")).join("\n");
      console.log(`${ok ? "OK  " : "ПЛОХО"} ${job.name}${times > 1 && job.times ? ` — ${hits} из ${times}` : ""}${!ok || process.env.LAB_VERBOSE ? `\n${details || "    Проверка сказала «Верно»."}` : ""}`);
    }
  }
  await Promise.all(Array.from({ length: Number(process.env.LAB_WORKERS ?? 4) }, worker));
  console.log(`\nПроверок ${jobs.length}, ошибок ${failures}, секунд ${Math.round((Date.now() - began) / 1000)}.`);
  return failures === 0;
}
