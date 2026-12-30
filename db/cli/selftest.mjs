// Самопроверка лаборатории для авторов и CI: работает на базе klyuch_selftest, базу и файлы ученика не трогает.
// Эталон обязан пройти свою проверку, неверный ответ — не пройти, а после всех эталонов урока
// каждое задание state и rules по-прежнему выполнено.
//
// Чужие ответы лежат в самих заданиях:
// - right и wrong — тексты ответов, верные и неверные, или swap(…) — эталон с заменой. В задании state каждый выполняется на своей копии базы;
// - fine и spoiled — верные и неверные состояния: { sql, undo }. Для большой базы, которую долго копировать. answer — что
//   при этом написано в файле ученика.
// - traps у заданий ClickHouse — { sql, say }: неверный ответ, на который проверка обязана сказать именно say.
// Гонка — дело случая, поэтому новый вариант прогоняют много раз: selftest 2-5 4 10.
import { spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkpoints, ensureTemplate, lessons, openCheckpoint } from "./checkpoints.mjs";
import { checkTask, FILES, languageOf, lessonFiles, loadLesson, looksAtBase, solutionFile } from "./check.mjs";
import { runClickHouseFile } from "./clickhouse.mjs";
import { ADMIN, dropDatabase, withDb, WORK_DB } from "./db.mjs";
import {
  countQueries, forgottenTransactions, leaksEmails, raceForBooking, survivesFailedCancels, waitForRestart,
} from "./http.mjs";
import { load } from "./load.mjs";
import { runMongo } from "./mongo.mjs";
import { putServerCode, putSolution } from "./server.mjs";

/** Что обязано быть сломано и что исправлено в коде сервера каждой точки. */
const SERVER_STATE = {
  "2-3": { emails: true, cabinet: 51, survives: false, accepted: "many", forgotten: false },
  "2-5": { emails: false, cabinet: 2, survives: true, accepted: "many", forgotten: false },
  "2-6": { emails: false, cabinet: 2, survives: true, accepted: "one", forgotten: false },
  "2-7": { emails: false, cabinet: 52, survives: true, accepted: "one", forgotten: true },
  "3-1": { emails: false, cabinet: 3, survives: true, accepted: "one", forgotten: false },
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

/** Эталоны прошлых заданий уже выполнены и проверены: второй раз их не гоняем. */
const TRUST = { trustNeeds: true };

/** Заведомо неверный ответ на языке задания. */
const WRONG = { sql: "SELECT 'неверно' AS answer;\n", redis: "PING\n", js: "db.nothing.find({})\n", mjs: "export async function load() {}\n" };

function writeAnswer(task, name, text) {
  const file = join(FILES, `${name}.${languageOf(task).type}`);
  writeFileSync(file, text);
  return file;
}

/** Выполнить эталон, который меняет базу; строки с объяснением — если не вышло. */
async function applySolution(task, text) {
  if (task.kind === "state") return runInPsql(text, task);
  // Вывод команд здесь только мешает читать отчёт.
  const { log } = console;
  const lines = [];
  console.log = (line) => lines.push(line);
  try {
    const ok = await (task.kind === "mongo" ? runMongo(text) : runClickHouseFile(text));
    return ok ? null : lines;
  } finally {
    console.log = log;
  }
}

async function runOnServer({ file }, ...solutions) {
  const now = Date.now();
  putSolution("/selftest", file, ...solutions);
  return waitForRestart(now);
}

const BEFORE = `${WORK_DB}_before`;

async function copyDatabase(from, to) {
  await dropDatabase(to);
  await withDb("postgres", async (admin) => {
    // Копию снимают только с базы, к которой никто не подключён, а сервер держит свои соединения открытыми.
    await admin.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1", [from]);
    await admin.query(`CREATE DATABASE ${to} OWNER student TEMPLATE ${from}`);
  }, ADMIN);
}

const textOf = (answer, solution) => (typeof answer === "function" ? answer(solution) : answer);

/** Один и тот же ответ проверяется times раз. hits — сколько раз проверка решила верно, problems — всё, что она сказала. */
async function checkMany(times, wanted, check) {
  let hits = 0;
  const problems = new Set();
  for (let i = 0; i < times; i++) {
    const result = await check();
    const accepted = !result.skipped && !result.problems;
    if (accepted === wanted) hits += 1;
    for (const problem of result.problems ?? []) problems.add(problem);
  }
  return { hits, problems: [...problems] };
}

/** Без аргумента — все уроки, с аргументом — один урок или одно его задание: пока его пишешь, остальные ждать незачем. */
export async function selftest(only, onlyTask, times = 1) {
  const started = Date.now();
  const dir = FILES;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  let failures = 0;
  const report = (ok, name, problems) => {
    if (!ok) failures += 1;
    console.log(`${ok ? "OK  " : "FAIL"} ${name}`);
    if (!ok && problems) console.log(problems.join("\n"));
  };

  /** Верный ответ обязан пройти, неверный — нет, и так каждый раз. */
  const judge = async (name, wanted, check) => {
    const { hits, problems } = await checkMany(times, wanted, check);
    report(hits === times, times > 1 ? `${name} — ${hits} из ${times}` : name, problems);
    if (times > 1 && !wanted && hits === times) console.log(problems.slice(0, 4).map((line) => `       ${line.trim().slice(0, 220)}`).join("\n"));
  };

  for (const point of only ? [only] : checkpoints.keys()) await ensureTemplate(point);
  putServerCode("/selftest", checkpoints.get("2-3").server);
  await openCheckpoint("2-3");
  const serverUp = await waitForRestart(0, 20_000);
  report(serverUp, "сервер для самопроверки отвечает (docker compose --profile selftest up -d)");
  for (const lesson of only ? [only] : lessons) {
    await openCheckpoint(lesson);
    if (lesson in SERVER_STATE && !onlyTask) {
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
      if (index + 1 < onlyTask) {
        // Прошлые задания только выполняем: без них не решить нужное.
        if (looksAtBase(task)) await applySolution(task, readFileSync(solution, "utf8"));
        if (task.kind === "server") await runOnServer(task, readFileSync(solution, "utf8"));
        continue;
      }
      if (index + 1 > onlyTask) break;
      const wrong = writeAnswer(task, "wrong", WRONG[languageOf(task).type]);
      const before = await checkTask(lesson, config, number, wrong, TRUST);
      report(Boolean(before.problems), `${name}: неверный ответ отклонён`);
      // То, что ученик делает до задания сам: готовит индекс, даёт нагрузку, ломает данные.
      const { sql: preparation, load: scenario } = task.prepare ?? {};
      const spoiled = preparation && runInPsql(preparation, { ownTransaction: true });
      if (spoiled) report(false, `${name}: подготовка не выполнилась`, spoiled);
      if (scenario) await load(scenario, 3);
      const text = readFileSync(solution, "utf8");
      if (task.kind === "state" && (task.right || task.wrong)) {
        await copyDatabase(WORK_DB, BEFORE);
        for (const [wanted, answers] of [[true, task.right], [false, task.wrong]]) {
          for (const [i, other] of (answers ?? []).entries()) {
            const sql = textOf(other, text);
            const file = writeAnswer(task, "attempt", sql);
            const failed = await applySolution(task, sql);
            if (failed) report(false, `${name}: вариант ${i + 1} не выполнился`, failed);
            else await judge(`${name}: ${wanted ? "другое верное решение принято" : "похожее неверное отклонено"} (${i + 1})`, wanted, () => checkTask(lesson, config, number, file, TRUST));
            await copyDatabase(BEFORE, WORK_DB);
          }
        }
        await dropDatabase(BEFORE);
      }
      if (looksAtBase(task)) {
        const failed = await applySolution(task, text);
        if (failed) report(false, `${name}: эталон не выполнился`, failed);
      }
      if (task.kind === "server") report(await runOnServer(task, text), `${name}: сервер перезапустился с эталоном`);
      await judge(`${name}: эталон принят`, true, () => checkTask(lesson, config, number, solution, TRUST));
      for (const [wanted, answers] of task.kind === "state" ? [] : [[true, task.right], [false, task.wrong]]) {
        for (const [i, other] of (answers ?? []).entries()) {
          const sql = textOf(other, text);
          const file = writeAnswer(task, "attempt", sql);
          const what = `${name}: ${wanted ? "другое верное решение принято" : "похожее неверное отклонено"} (${i + 1})`;
          // Код, который не запустился, проверка тоже отклонит, но ничего этим не докажет.
          if (task.kind === "server" && !(await runOnServer(task, text, sql))) report(false, `${what}: сервер с ним не запустился`);
          else {
            await judge(what, wanted, async () => {
              // Прошлый круг мог испортить сервер: каждый начинаем с перезапуска, иначе повторы ничего не доказывают.
              if (task.kind === "server" && times > 1) await runOnServer(task, text, sql);
              return checkTask(lesson, config, number, file, TRUST);
            });
          }
        }
      }
      for (const [i, { sql, say }] of (task.traps ?? []).entries()) {
        const { problems } = await checkTask(lesson, config, number, writeAnswer(task, "attempt", textOf(sql, text)), TRUST);
        const flat = (lines) => lines.map((line) => line.trim()).join(" ");
        const said = problems ?? ["Ответ принят."];
        report(flat(said).endsWith(flat(say.trim().split("\n"))), `${name}: известная ошибка объяснена (${i + 1})`, said);
      }
      // Верный ответ сразу после неверных: проверка ничего за собой не оставляет.
      if (task.traps) await judge(`${name}: эталон принят после ошибок`, true, () => checkTask(lesson, config, number, solution, TRUST));
      if (task.kind === "server" && (task.right || task.wrong)) await runOnServer(task, text);
      // Другое состояние базы, верное или только похожее на верное: меняем, проверяем, возвращаем.
      for (const [wanted, states] of [[true, task.fine], [false, task.spoiled]]) {
        for (const [i, { sql, undo, answer }] of (states ?? []).entries()) {
          const change = async (text) => {
            const failed = text && (await applySolution({ ...task, ownTransaction: true }, text));
            if (failed) report(false, `${name}: состояние ${i + 1} не получилось`, failed);
          };
          const file = answer ? writeAnswer(task, "attempt", answer) : solution;
          await change(sql);
          await judge(`${name}: ${wanted ? "другое верное состояние принято" : "похожее неверное состояние отклонено"} (${i + 1})`, wanted, () => checkTask(lesson, config, number, file, TRUST));
          await change(undo);
        }
      }
    }
    for (const [index, task] of config.tasks.entries()) {
      if (onlyTask || (task.kind !== "server" && !looksAtBase(task))) continue;
      const { problems } = await checkTask(lesson, config, index + 1, solutionFile(lesson, index + 1), TRUST);
      report(!problems, `${lesson}, задание ${index + 1}: держится до конца урока`, problems);
    }
  }
  await dropDatabase(WORK_DB);
  // Её создаёт урок 2-6: там разворачивают копию.
  await dropDatabase(`${WORK_DB}_copy`);
  await dropDatabase(BEFORE);
  console.log(failures ? `\nПровалено: ${failures}` : `\nВсё в порядке. Минут: ${((Date.now() - started) / 60_000).toFixed(1)}.`);
  return failures === 0;
}
