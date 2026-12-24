// Самопроверка лаборатории для авторов и CI: работает на базе klyuch_selftest, базу и файлы ученика не трогает.
// Эталон обязан пройти свою проверку, неверный ответ — не пройти, а после всех эталонов урока
// каждое задание state и rules по-прежнему выполнено.
import { spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkpoints, ensureTemplate, lessons, openCheckpoint } from "./checkpoints.mjs";
import { checkTask, FILES, lessonFiles, loadLesson, solutionFile } from "./check.mjs";
import { dropDatabase, withDb, WORK_DB } from "./db.mjs";
import {
  countQueries, forgottenTransactions, leaksEmails, raceForBooking, survivesFailedCancels, waitForRestart,
} from "./http.mjs";
import { load } from "./load.mjs";
import { putServerCode, putSolution } from "./server.mjs";

/** Что обязано быть сломано и что исправлено в коде сервера каждой точки. */
const SERVER_STATE = {
  "2-3": { emails: true, cabinet: 51, survives: false, accepted: "many", forgotten: false },
  "2-5": { emails: false, cabinet: 2, survives: true, accepted: "many", forgotten: false },
  "2-6": { emails: false, cabinet: 2, survives: true, accepted: "one", forgotten: false },
  "2-7": { emails: false, cabinet: 52, survives: true, accepted: "one", forgotten: true },
};

async function testServer(lesson, report) {
  const expected = SERVER_STATE[lesson];
  const now = Date.now();
  const { changed } = putServerCode("/selftest", checkpoints.get(lesson).server);
  if (!(await waitForRestart(changed ? now : 0))) return report(false, `${lesson}, сервер: не перезапустился с новым кодом`);

  report((await leaksEmails()) === expected.emails, `${lesson}, сервер: поиск ${expected.emails ? "отдаёт" : "не отдаёт"} чужие почты`);
  const { response, queries } = await countQueries("GET", "/owners/2/apartments");
  report(response.status === 200 && response.body.length === 50, `${lesson}, сервер: в кабинете 50 квартир`);
  report(queries === expected.cabinet, `${lesson}, сервер: кабинет стоит ${expected.cabinet} запросов`, [`  Вышло ${queries}.`]);
  const month = await countQueries("GET", "/owners/2/report?month=2029-08");
  report(month.response.body?.length > 0, `${lesson}, сервер: отчёт за август не пустой`);

  // Гонка — дело случая: повторяем. Незащищённый сервер ошибётся хотя бы раз, защищённый — ни разу.
  const rounds = [];
  for (let i = 0; i < 5; i++) rounds.push(await raceForBooking());
  const accepted = rounds.map(({ answers }) => answers[201] ?? 0);
  const details = [JSON.stringify(rounds.map(({ answers, wait }) => ({ ...answers, wait })))];
  if (expected.accepted === "one") {
    report(accepted.every((n) => n === 1), `${lesson}, сервер: в гонке всегда одна бронь`, details);
    report(rounds.every(({ answers, wait }) => answers[409] === 19 && wait < 1000), `${lesson}, сервер: остальным — быстрый отказ`, details);
  } else {
    report(accepted.some((n) => n > 1), `${lesson}, сервер: гонка даёт двойные брони (${accepted.join(", ")})`, details);
  }
  // Утечка портит пул до перезапуска, поэтому проверяется последней.
  const survives = await survivesFailedCancels();
  report((await forgottenTransactions()) > 0 === expected.forgotten, `${lesson}, сервер: забытая транзакция ${expected.forgotten ? "есть" : "не появилась"}`);
  if (!expected.forgotten) report(survives === expected.survives, `${lesson}, сервер: после ошибок отмены ${expected.survives ? "отвечает" : "молчит"}`);
}

/** Как у ученика: через psql, где работают \\copy и \\i. Имя базы в тексте — ученическое, подставляем своё. */
function runInPsql(sql, { ownTransaction = false } = {}) {
  const file = join(FILES, "run.sql");
  writeFileSync(file, sql.replaceAll("klyuch", WORK_DB));
  const args = [...(ownTransaction ? [] : ["-1"]), "-X", "-q", "-v", "ON_ERROR_STOP=1", "-d", WORK_DB, "-f", file];
  const { status, stderr } = spawnSync("psql", args, { cwd: FILES, encoding: "utf8", env: { ...process.env, PGDATABASE: WORK_DB } });
  return status === 0 ? null : [stderr];
}

async function runOnServer({ file }, method) {
  const now = Date.now();
  putSolution("/selftest", file, method);
  return waitForRestart(now);
}

/** Без аргумента — все уроки, с аргументом — только один: пока его пишешь, остальные ждать незачем. */
export async function selftest(only) {
  const dir = FILES;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const wrong = join(dir, "wrong.sql");
  writeFileSync(wrong, "SELECT 'неверно' AS answer;\n");
  let failures = 0;
  const report = (ok, name, problems) => {
    if (!ok) failures += 1;
    console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
    if (!ok && problems) console.log(problems.join("\n"));
  };

  for (const point of only ? [only] : checkpoints.keys()) await ensureTemplate(point);
  putServerCode("/selftest", checkpoints.get("2-3").server);
  await openCheckpoint("2-3");
  const serverUp = await waitForRestart(0, 20_000);
  report(serverUp, "сервер для самопроверки отвечает (docker compose --profile selftest up -d)");
  for (const lesson of only ? [only] : lessons) {
    await openCheckpoint(lesson);
    if (lesson in SERVER_STATE) {
      if (serverUp) await testServer(lesson, report);
      await openCheckpoint(lesson);
    }
    const config = await loadLesson(lesson);
    if (config.tasks.some(({ kind }) => kind === "server")) {
      if (!serverUp) continue;
      const now = Date.now();
      const { changed } = putServerCode("/selftest", checkpoints.get(lesson).server);
      // Прошлые пробы могли оставить сервер без свободных соединений: любая правка его перезапустит.
      if (!changed) appendFileSync("/selftest/server/src/main.ts", `// ${now}\n`);
      await waitForRestart(now);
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
      // То, что ученик делает до задания сам: готовит индекс, даёт нагрузку, ломает данные.
      const { sql: preparation, load: scenario } = task.prepare ?? {};
      const spoiled = preparation && runInPsql(preparation, { ownTransaction: true });
      if (spoiled) report(false, `${name}: подготовка не выполнилась`, spoiled);
      if (scenario) await load(scenario, 3);
      const text = readFileSync(solution, "utf8");
      if (task.kind === "state") {
        const failed = runInPsql(text, task);
        if (failed) report(false, `${name}: эталон не выполнился`, failed);
      }
      if (task.kind === "server") report(await runOnServer(task, text), `${name}: сервер перезапустился с эталоном`);
      const after = await checkTask(lesson, config, number, solution);
      report(!after.skipped && !after.problems, `${name}: эталон принят`, after.problems);
      for (const [verdict, answers] of [["right", task.right], ["wrong", task.wrong]]) {
        for (const [i, sql] of (answers ?? []).entries()) {
          const file = join(dir, "attempt.sql");
          writeFileSync(file, sql);
          if (task.kind === "server") await runOnServer(task, sql);
          const { problems } = await checkTask(lesson, config, number, file);
          const ok = verdict === "right" ? !problems : Boolean(problems);
          report(ok, `${name}: ${verdict === "right" ? "другое верное решение принято" : "похожее неверное отклонено"} (${i + 1})`, problems);
        }
      }
      if (task.kind === "server" && (task.right || task.wrong)) await runOnServer(task, text);
      // Состояние базы, похожее на верное: портим, ждём отказа, возвращаем.
      for (const [i, { sql, undo }] of (task.spoiled ?? []).entries()) {
        await withDb(WORK_DB, (db) => db.query(sql));
        const { problems } = await checkTask(lesson, config, number, solution);
        report(Boolean(problems), `${name}: похожее неверное состояние отклонено (${i + 1})`);
        await withDb(WORK_DB, (db) => db.query(undo));
      }
    }
    for (const [index, task] of config.tasks.entries()) {
      if (task.kind === "query") continue;
      const { problems } = await checkTask(lesson, config, index + 1, wrong);
      report(!problems, `${lesson}, задание ${index + 1}: держится до конца урока`, problems);
    }
  }
  await dropDatabase(WORK_DB);
  // Её создаёт урок 2-6: там разворачивают копию.
  await dropDatabase(`${WORK_DB}_copy`);
  console.log(failures ? `\nПровалено: ${failures}` : "\nВсё в порядке.");
  return failures === 0;
}
