// Самопроверка лаборатории для авторов и CI. Возвращает машины к началу урока, поэтому запускают её в своём проекте Docker, а не рядом с работой ученика.
// Для каждого задания: начало урока не проходит, эталон проходит, и второй раз подряд тоже; другие верные решения проходят, неверные — нет;
// эталон после неверного решения проходит без сброса урока. Решения — это команды, которые набирает ученик; секции «# на app» говорят, на какой машине.
// lab selftest 1-3 — один урок, 1-3 2 — одно задание, 1-3 2 10 — эталон десять раз подряд.
import { checkTask, currentLesson, lessons, loadLesson, ownNet, readSolution } from "./check.mjs";
import { reset, student } from "./machines.mjs";
import { FAST } from "./world.mjs";

/** «# на app» — где выполнять следующие команды. */
export function sections(text) {
  const parts = [];
  for (const line of text.split("\n")) {
    const where = /^# на (\w+)$/.exec(line)?.[1];
    if (where) parts.push({ where, lines: [] });
    else if (parts.length > 0) parts.at(-1).lines.push(line);
    else if (line.trim()) throw new Error(`Решение начинается без «# на …»: ${line}`);
  }
  return parts.map(({ where, lines }) => ({ where, script: lines.join("\n").trim() }));
}

async function play(answer, strict) {
  // Урок 1-3 ждёт, пока выйдет срок записи об имени: в быстром режиме он короче.
  const text = FAST ? ownNet(answer).replaceAll("sleep 120", "sleep 16") : ownNet(answer);
  for (const { where, script } of sections(text)) {
    const { code, out, err } = await student(where, strict ? `set -e\n${script}` : script);
    if (strict && code !== 0) throw new Error(`Команды на ${where} кончились кодом ${code}:\n${script}\n${err || out}`);
  }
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
  const probe = async (task) => {
    try {
      const problems = await checkTask(task);
      return { problems, broken: false };
    } catch (error) {
      return { problems: [`  Проверка сломалась: ${error.stack}`], broken: true };
    }
  };

  for (const lesson of lessons.filter((name) => !only || name === only)) {
    const { tasks, rush } = await loadLesson(lesson);
    const solutions = tasks.map((_, index) => readSolution(lesson, index + 1));
    /** Урок с начала, прошлые задания решены эталоном. */
    const begin = async (index) => {
      await reset(lesson);
      await currentLesson();
      for (let i = 0; i < index; i += 1) await play(solutions[i], true);
    };
    for (const [index, task] of tasks.entries()) {
      if (onlyTask && onlyTask !== index + 1) continue;
      const name = `${lesson}, задание ${index + 1}`;
      const expect = async (wanted, what, prepare) => {
        try {
          await prepare();
        } catch (error) {
          report(false, `${name}: ${what}`, [`  ${error.message}`]);
          return false;
        }
        const { problems, broken } = await probe(task);
        const ok = (problems.length === 0) === wanted && !broken;
        report(ok, `${name}: ${what}`, problems.length > 0 ? problems : ["  Проверка сказала «Верно»."]);
        return ok;
      };
      const good = async () => play(solutions[index], true);

      await expect(false, "начало отклонено", () => begin(index));
      if (!(await expect(true, "эталон принят", good))) continue;
      for (let i = 1; i < Math.max(times, 2); i += 1) await expect(true, "та же проверка ещё раз", () => {});
      for (const { name: what, run } of task.right ?? []) await expect(true, `верно и так: ${what}`, async () => { await begin(index); await play(run, true); });
      // heals: false — неверный шаг необратим (снимки удалены) или эталон на его месте уже не сработает.
      // heals: "nginx" — ученик возвращает прежние настройки nginx и делает как в эталоне.
      for (const { name: what, run, heals = true } of task.wrong ?? []) {
        await expect(false, `отклонено: ${what}`, async () => {
          await begin(index);
          if (heals === "nginx") await play("# на door\nsudo cp /etc/nginx/conf.d/gavan.conf /var/lib/lab/gavan.conf", true);
          await play(run);
        });
        if (heals) await expect(true, "  эталон сразу после этого, без сброса", async () => {
          if (heals === "nginx") await play("# на door\nsudo cp /var/lib/lab/gavan.conf /etc/nginx/conf.d/gavan.conf\nsudo systemctl reload nginx\nsleep 1", true);
          await good();
        });
      }
    }
    if (rush && !onlyTask) {
      // Ученик починил всё подряд и сразу проверяет, а ноутбук ещё помнит, как было. Верная починка не должна получить отказ.
      await reset(lesson);
      await currentLesson();
      await play(rush.before);
      for (const solution of solutions) await play(solution, true);
      const { code } = await student("laptop", rush.stillRemembers);
      report(code === 0, `${lesson}: ${rush.name} — сцена устроена`, ["  Ноутбук уже всё забыл, проверять нечего."]);
      for (const [index, task] of tasks.entries()) {
        const { problems } = await probe(task);
        report(problems.length === 0, `${lesson}, задание ${index + 1}: принято сразу, хотя ${rush.name}`, problems);
      }
    }
    if (!onlyTask) {
      await begin(tasks.length);
      for (const [index, task] of tasks.entries()) {
        const { problems } = await probe(task);
        report(problems.length === 0, `${lesson}, задание ${index + 1}: держится до конца урока`, problems);
      }
    }
  }
  console.log(`\nПроверок ${done}, ошибок ${failures}, минут ${((Date.now() - began) / 60_000).toFixed(1)}.`);
  return failures === 0;
}
