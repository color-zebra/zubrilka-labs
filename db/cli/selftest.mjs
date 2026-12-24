// Самопроверка лаборатории для авторов и CI: работает на базе klyuch_selftest, базу и файлы ученика не трогает.
// Эталон обязан пройти свою проверку, неверный ответ — не пройти, а после всех эталонов урока
// каждое задание state и rules по-прежнему выполнено.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkpoints, ensureTemplate, lessons, openCheckpoint } from "./checkpoints.mjs";
import { checkTask, lessonFiles, loadLesson, solutionFile } from "./check.mjs";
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

  for (const point of checkpoints.keys()) await ensureTemplate(point);
  for (const lesson of lessons) {
    await openCheckpoint(lesson);
    const config = await loadLesson(lesson);
    if (!config) {
      console.log(`     ${lesson}: точка собрана, заданий пока нет`);
      continue;
    }
    if (existsSync(lessonFiles(lesson))) cpSync(lessonFiles(lesson), join(dir, lesson), { recursive: true });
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
        // Как у ученика: через psql, где работают \copy и \i.
        const run = spawnSync("psql", ["-X1q", "-v", "ON_ERROR_STOP=1", "-d", WORK_DB, "-f", solution], { cwd: dir, encoding: "utf8" });
        if (run.status !== 0) report(false, `${name}: эталон не выполнился`, [run.stderr]);
      }
      const after = await checkTask(lesson, config, number, solution);
      report(!after.skipped && !after.problems, `${name}: эталон принят`, after.problems);
      for (const [verdict, answers] of [["right", task.right], ["wrong", task.wrong]]) {
        for (const [i, sql] of (answers ?? []).entries()) {
          const file = join(dir, "attempt.sql");
          writeFileSync(file, sql);
          const { problems } = await checkTask(lesson, config, number, file);
          const ok = verdict === "right" ? !problems : Boolean(problems);
          report(ok, `${name}: ${verdict === "right" ? "другое верное решение принято" : "похожее неверное отклонено"} (${i + 1})`, problems);
        }
      }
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
