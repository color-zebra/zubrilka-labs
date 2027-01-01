// Самопроверка лаборатории для авторов и CI. Возвращает кластер и папку к началу урока, поэтому запускают её в своём проекте Docker и в своём клоне.
// Для каждого задания: начало урока и неверные решения не проходят; эталон проходит, и второй раз подряд тоже; другие верные решения проходят.
// together в уроке — решены не все задания или не по порядку: вердикт каждого не должен зависеть от соседей.
// Каждая проверка сама начинается с чистого кластера, поэтому от прошлой попытки в нём ничего не остаётся.
// lab selftest 2-1 — один урок, 2-1 2 — одно задание, 2-1 2 10 — эталон десять раз подряд, 2-5 0 — только случаи together.
import { checkTask, lessons, loadLesson, prepare, readSolution } from "./check.mjs";
import { edit } from "./edit.mjs";
import { layOut } from "./folder.mjs";
import { run, TOURS } from "./world.mjs";

/** Ответ — правки файлов строкой или { edit, run }: run — команды в терминале, которые ученик набрал после deploy.sh. */
const play = (answer) => edit(typeof answer === "string" ? answer : (answer.edit ?? ""));

export async function selftest(only, onlyTask, times) {
  const began = Date.now();
  let done = 0;
  let failures = 0;
  function report(ok, what, details = []) {
    done += 1;
    if (!ok) failures += 1;
    console.log(`${ok ? "OK  " : "ПЛОХО"} ${what}${ok && !process.env.LAB_VERBOSE ? "" : `\n${details.join("\n")}`}`);
  }

  for (const lesson of lessons.filter((name) => !only || name === only)) {
    const config = await loadLesson(lesson);
    const { tasks } = config;
    const solutions = tasks.map((_, index) => readSolution(lesson, index + 1));
    /** Папка в начале урока, прошлые задания решены эталоном. */
    const begin = (index) => {
      layOut(lesson, { keep: false });
      for (let i = 0; i < index; i += 1) edit(solutions[i]);
    };
    for (const [index, task] of tasks.entries()) {
      if (onlyTask !== undefined && onlyTask !== index + 1) continue;
      const expect = async (wanted, what, answer) => {
        const from = Date.now();
        let problems;
        let broken = false;
        try {
          if (answer?.run) {
            // Ученик выкатил, починил руками и только потом проверяет.
            await prepare(config);
            await run("bash", ["-c", answer.run], { cwd: TOURS });
          }
          const said = await prepare(config);
          problems = await checkTask(task);
          if (process.env.LAB_VERBOSE && problems.length > 0) problems.unshift(...said);
        } catch (error) {
          broken = true;
          problems = [`  Проверка сломалась: ${error.stack}`];
        }
        const rejected = problems.length > 0;
        const ok = rejected !== wanted && !broken;
        report(ok, `${lesson}, задание ${index + 1}: ${what} (${Math.round((Date.now() - from) / 1000)} с)`, rejected ? problems : ["  Проверка сказала «Верно»."]);
        return ok;
      };

      begin(index);
      await expect(false, "начало отклонено");
      // Неверные раньше эталона: проверка, которая принимает неверное, хуже сломанной.
      for (const { name, ...answer } of task.wrong ?? []) {
        begin(index);
        play(answer);
        await expect(false, `отклонено: ${name}`, answer);
      }
      begin(index);
      play(solutions[index]);
      if (!(await expect(true, "эталон принят"))) continue;
      for (let i = 1; i < Math.max(times, 2); i += 1) await expect(true, "та же проверка ещё раз");
      for (const { name, ...answer } of task.right ?? []) {
        begin(index);
        play(answer);
        await expect(true, `верно и так: ${name}`, answer);
      }
    }
    for (const { name, solved, edit: extra, want } of onlyTask ? [] : (config.together ?? [])) {
      layOut(lesson, { keep: false });
      solved.forEach((number) => edit(solutions[number - 1]));
      edit(extra ?? "");
      await prepare(config);
      for (const [number, wanted] of Object.entries(want)) {
        const problems = await checkTask(tasks[number - 1]).catch((error) => [`  Проверка сломалась: ${error.stack}`]);
        const ok = wanted instanceof RegExp ? wanted.test(problems.join("\n")) : (problems.length === 0) === wanted && !/сломалась/.test(problems.join());
        report(ok, `${lesson}, ${name}: задание ${number} ${wanted === true ? "принято" : "отклонено"}`, problems.length ? problems : ["  Проверка сказала «Верно»."]);
      }
    }
    if (onlyTask === undefined) {
      begin(tasks.length);
      await prepare(config);
      for (const [index, task] of tasks.entries()) {
        const problems = await checkTask(task);
        report(problems.length === 0, `${lesson}, задание ${index + 1}: держится до конца урока`, problems);
      }
    }
  }
  console.log(`\nПроверок ${done}, ошибок ${failures}, минут ${((Date.now() - began) / 60_000).toFixed(1)}.`);
  return failures === 0;
}
