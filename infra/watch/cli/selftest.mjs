// Самопроверка лаборатории для авторов и CI. Переписывает папку ученика, поэтому запускают её в своём проекте Docker и в своём клоне.
// Для каждого задания: начало урока и неверные решения не проходят; эталон проходит, и второй раз подряд тоже; другие верные решения проходят.
// В конце урок решают ещё раз подряд, как ученик: с неудачными проверками и пробами (tried) по дороге.
// lab selftest 3-1 — один урок, 3-1 2 — одно задание, 3-1 2 10 — эталон десять раз подряд.
import { begin as layLesson, checkTask, lessons, loadLesson, prepare, readSolution } from "./check.mjs";
import { edit } from "./edit.mjs";
import { FOLDER } from "./folder.mjs";
import { run, Stop } from "./world.mjs";

/** Ответ — правки файлов строкой или { edit, run }: run — команды в терминале, которые ученик набрал. */
async function play(answer) {
  edit(answer.edit ?? "");
  if (!answer.run) return;
  const { code, out, err } = await run("bash", ["-c", answer.run], { cwd: FOLDER });
  if (code !== 0) throw new Error(`Команда ответа не выполнилась: ${out}\n${err}`);
}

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
    const solutions = tasks.map((task, index) => ({ edit: readSolution(lesson, index + 1), run: task.run }));
    /** Начало урока, прошлые задания решены эталоном. */
    const begin = async (index) => {
      await layLesson(lesson, { keep: false });
      for (let i = 0; i < index; i += 1) await play(solutions[i]);
    };
    const probe = async (task) => {
      try {
        await prepare(config);
        return await checkTask(task);
      } catch (error) {
        return error instanceof Stop ? [`  ${error.message}`] : [`  Проверка сломалась: ${error.stack}`];
      }
    };
    for (const [index, task] of tasks.entries()) {
      if (onlyTask !== undefined && onlyTask !== index + 1) continue;
      const expect = async (wanted, what, why) => {
        const from = Date.now();
        const problems = await probe(task);
        const text = problems.join("\n");
        const ok = wanted ? problems.length === 0 : problems.length > 0 && !text.includes("Проверка сломалась") && (!why || why.test(text));
        report(ok, `${lesson}, задание ${index + 1}: ${what} (${((Date.now() - from) / 1000).toFixed(1)} с)`, problems.length > 0 ? problems : ["  Проверка сказала «Верно»."]);
        return ok;
      };

      await begin(index);
      await expect(false, "начало отклонено");
      // Неверные раньше эталона: проверка, которая принимает неверное, хуже сломанной. why — на чём ответ обязан споткнуться.
      for (const { name, why, ...answer } of task.wrong ?? []) {
        await begin(index);
        await play(answer);
        await expect(false, `отклонено: ${name}`, why);
      }
      await begin(index);
      await play(solutions[index]);
      if (!(await expect(true, "эталон принят"))) continue;
      for (let i = 1; i < Math.max(times, 2); i += 1) await expect(true, "та же проверка ещё раз");
      for (const { name, ...answer } of task.right ?? []) {
        await begin(index);
        await play(answer);
        await expect(true, `верно и так: ${name}`);
      }
    }
    if (onlyTask === undefined) {
      await begin(tasks.length);
      for (const [index, task] of tasks.entries()) {
        const problems = await probe(task);
        report(problems.length === 0, `${lesson}, задание ${index + 1}: держится до конца урока`, problems);
      }
      // Ученик проверяет и до того, как решил, и не по одному разу. Неудачи не должны мешать потом верному решению.
      await begin(0);
      for (const [index, task] of tasks.entries()) {
        for (const each of tasks) await probe(each);
        if (task.tried) {
          await play({ run: task.tried });
          for (const each of tasks) await probe(each);
        }
        await play(solutions[index]);
        const problems = await probe(task);
        report(problems.length === 0, `${lesson}, задание ${index + 1}: принято после неудачных проверок`, problems);
      }
    }
  }
  console.log(`\nПроверок ${done}, ошибок ${failures}, минут ${((Date.now() - began) / 60_000).toFixed(1)}.`);
  return failures === 0;
}
