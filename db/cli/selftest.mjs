// Самопроверка лаборатории для авторов и CI: на отдельной базе, файлы ученика не трогает.
// Эталон обязан пройти свою проверку, неверный ответ — не пройти, а после всех эталонов урока
// каждое задание state и rules по-прежнему выполнено.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkpoints, openCheckpoint } from "./checkpoints.mjs";
import { checkTask, loadLesson, solutionFile } from "./check.mjs";
import { withDb, WORK_DB } from "./db.mjs";

export async function selftest() {
  const dir = mkdtempSync(join(tmpdir(), "lab-"));
  const wrong = join(dir, "wrong.sql");
  writeFileSync(wrong, "SELECT 'неверно' AS answer;\n");
  let failures = 0;
  const report = (ok, name, problems) => {
    if (!ok) failures += 1;
    console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
    if (!ok && problems) console.log(problems.join("\n"));
  };

  for (const lesson of checkpoints.keys()) {
    await openCheckpoint(lesson);
    const config = await loadLesson(lesson);
    if (!config) {
      console.log(`     ${lesson}: точка собрана, заданий пока нет`);
      continue;
    }
    for (const [index, task] of config.tasks.entries()) {
      const number = index + 1;
      const name = `${lesson}, задание ${number}`;
      const solution = solutionFile(lesson, number);
      if (!existsSync(solution)) {
        report(false, `${name}: нет эталона`);
        continue;
      }
      const before = await checkTask(lesson, config, number, wrong);
      report(Boolean(before.problems), `${name}: неверный ответ отклонён`);
      if (task.kind !== "query") {
        await withDb(WORK_DB, (db) => db.query(readFileSync(solution, "utf8")));
      }
      const after = await checkTask(lesson, config, number, solution);
      report(!after.skipped && !after.problems, `${name}: эталон принят`, after.problems);
    }
    for (const [index, task] of config.tasks.entries()) {
      if (task.kind === "query") continue;
      const { problems } = await checkTask(lesson, config, index + 1, wrong);
      report(!problems, `${lesson}, задание ${index + 1}: держится до конца урока`, problems);
    }
  }
  await withDb("postgres", (admin) => admin.query(`DROP DATABASE IF EXISTS ${WORK_DB} WITH (FORCE)`));
  console.log(failures ? `\nПровалено: ${failures}` : "\nВсё в порядке.");
  return failures === 0;
}
