// Проверка заданий. Виды:
// - query: сравнить ответ с эталоном; с pages — ещё и сколько страниц прочитал запрос. Если есть probe, команда что-то
//   меняет: эталон и ответ выполняются на одинаковых данных (given), и сравниваются не они, а то, что показал probe;
// - state: что стало с базой. compare — сравнить таблицы с точкой следующего урока, rules — вставить хорошие и плохие
//   строки, facts — запросы, которые возвращают текст замечания, plans — чужие запросы и предел страниц,
//   leftovers — как facts, но после plans;
// - server: как отвечает сервер «Ключа», запросы пишет сама проверка (probe — функция).
// После query и state база остаётся прежней.
import { existsSync, readFileSync } from "node:fs";
import { ensureTemplate } from "./checkpoints.mjs";
import { explainDifference, plural } from "./compare.mjs";
import { runQuery, withDb, WORK_DB } from "./db.mjs";
import { isPoolDead, isServerUp, NO_SERVER, POOL_IS_DEAD, waitForSavedCode } from "./http.mjs";

/** Папка с файлами ученика; у самопроверки своя. */
export const FILES = WORK_DB === "klyuch" ? "/lab/workspace" : "/selftest/files";

export async function loadLesson(lesson) {
  const file = `/lab/lessons/${lesson}/lesson.mjs`;
  return existsSync(file) ? (await import(file)).default : null;
}

/** Готовые файлы урока: start кладёт их рядом с заготовками. */
export const lessonFiles = (lesson) => `/lab/lessons/${lesson}/files`;

/** Эталон: запрос или, если задание про сервер, метод на TypeScript. */
export function solutionFile(lesson, task) {
  const file = `/lab/lessons/${lesson}/solutions/${task}`;
  return existsSync(`${file}.ts`) ? `${file}.ts` : `${file}.sql`;
}

const withoutComments = (sql) => sql.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--.*$/gm, "");

/** Файл ученика; если в нём одни комментарии — пустая строка. */
export function readAnswer(file) {
  if (!existsSync(file)) return "";
  const sql = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  return withoutComments(sql).trim() ? sql : "";
}

async function rollingBack(client, work) {
  await client.query("BEGIN");
  try {
    return await work();
  } finally {
    await client.query("ROLLBACK");
  }
}

const describeError = (error) => [`  База ответила ошибкой: ${error.message}`, ...(error.hint ? [`  Подсказка базы: ${error.hint}`] : [])];

/** План выполненного запроса: сколько страниц он прочитал. null — в тексте несколько команд или это не запрос. */
async function countPages(db, sql) {
  const { rows } = await db.query({ text: `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`, rowMode: "array" });
  if (!rows?.length) return null;
  const { Plan: plan } = JSON.parse(rows[0][0])[0];
  return plan["Shared Hit Blocks"] + plan["Shared Read Blocks"];
}

const tooManyPages = (pages, limit) => `прочитал ${plural(pages, "страницу", "страницы", "страниц")}, а хватает ${limit}`;

/** Выполнить команду и посмотреть, что она оставила после себя. Ошибка — тоже ответ: база осталась прежней. */
async function runAndLook(db, task, sql) {
  await db.query("SAVEPOINT attempt");
  let error = null;
  try {
    await db.query(sql);
  } catch (caught) {
    error = caught;
    await db.query("ROLLBACK TO attempt");
  }
  const seen = await runQuery(db, task.probe);
  await db.query("ROLLBACK TO attempt");
  return { error, seen };
}

async function checkEffect(db, task, solution, answer) {
  for (const { what, sql } of [{ sql: "SELECT 1" }, ...(task.variants ?? [])]) {
    await db.query("SAVEPOINT given");
    await db.query(task.given);
    await db.query(sql);
    const expected = await runAndLook(db, task, solution);
    const mine = await runAndLook(db, task, answer);
    await db.query("ROLLBACK TO given");
    if (mine.error && !expected.error) return [...(what ? [`  Если ${what}:`] : []), ...describeError(mine.error)];
    const difference = explainDifference(mine.seen, expected.seen);
    if (difference) return [what ? `  Команда сработала, но если ${what}, в базе останется не то.` : "  Команда выполнилась, но в базе не то, что нужно.", ...difference];
  }
  return null;
}

/** Запрос мог сойтись случайно: повторяем его на чуть изменённых данных. Всё внутри транзакции с откатом. */
async function checkOnOtherData(db, task, solution, answer) {
  for (const { what, sql } of task.variants ?? []) {
    await db.query("SAVEPOINT variant");
    let expected = null;
    let problems = null;
    try {
      await db.query(sql);
      expected = await runQuery(db, solution);
      problems = explainDifference(await runQuery(db, answer), expected, task);
    } catch (error) {
      // Не вставились сами данные (у ученика своё правило в таблице) — на этом варианте не проверяем.
      if (expected) problems = describeError(error);
    }
    await db.query("ROLLBACK TO variant");
    if (problems) return [`  На нынешних данных ответ сошёлся, но если ${what}, запрос ошибётся.`, ...problems];
  }
  return null;
}

async function checkQuery(lesson, task, number, answerFile) {
  const answer = readAnswer(answerFile);
  // Слово в начале команды: END в середине запроса закрывает CASE и транзакции не касается.
  if (/(^|;)\s*(begin|start|commit|rollback|abort|end)\b/i.test(withoutComments(answer))) {
    return { problems: ["  Уберите BEGIN, COMMIT и ROLLBACK: здесь нужен только сам запрос."] };
  }
  return withDb(WORK_DB, (db) =>
    rollingBack(db, async () => {
      const solution = readFileSync(solutionFile(lesson, number), "utf8");
      if (task.probe) return { problems: await checkEffect(db, task, solution, answer).catch(describeError) };
      let expected;
      try {
        expected = await runQuery(db, solution);
      } catch (error) {
        return { problems: ["  Этому заданию не хватает таблиц из предыдущих заданий урока.", ...describeError(error)] };
      }
      let mine;
      try {
        mine = await runQuery(db, answer);
      } catch (error) {
        return { problems: describeError(error) };
      }
      const problems = explainDifference(mine, expected, task) ?? (await checkOnOtherData(db, task, solution, answer));
      if (problems || !task.pages) return { problems };
      const pages = await countPages(db, answer);
      if (pages === null) return { problems: ["  Ответ верный. Оставьте в файле один запрос, чтобы посчитать его страницы."] };
      return { problems: pages > task.pages ? [`  Ответ верный, но запрос ${tooManyPages(pages, task.pages)}. ${task.pagesHint}`] : null };
    }),
  );
}

const tableExists = (table) =>
  withDb(WORK_DB, async (db) => (await db.query("SELECT to_regclass($1) IS NOT NULL AS found", [`public.${table}`])).rows[0].found === "t");

async function checkState(task, after) {
  const reference = await ensureTemplate(after);
  const problems = [];
  for (const { what, sql, table } of task.compare) {
    if (table && !(await tableExists(table))) {
      problems.push(`  Таблицы ${table} пока нет.`);
      break;
    }
    const expected = await withDb(reference, (db) => runQuery(db, sql));
    try {
      const difference = explainDifference(await withDb(WORK_DB, (db) => runQuery(db, sql)), expected);
      if (difference) problems.push(`  ${what}:`, ...difference);
    } catch (error) {
      problems.push(`  ${what}:`, ...describeError(error));
    }
  }
  return { problems: problems.length ? problems : null };
}

/** Каждая проба — в своей точке сохранения: плохая строка не мешает следующим. */
async function checkRules(task) {
  return withDb(WORK_DB, (db) =>
    rollingBack(db, async () => {
      const problems = [];
      for (const { what, sql, error: expected } of task.rules) {
        await db.query("SAVEPOINT probe");
        let code = null;
        let message = "";
        try {
          await db.query(sql);
        } catch (error) {
          code = error.code;
          message = error.message;
        }
        await db.query("ROLLBACK TO probe");
        if (expected && !code) problems.push(`  База приняла то, что должна отвергнуть: ${what}.`);
        else if (expected && ![expected].flat().includes(code)) {
          problems.push(`  ${what}: база отказала, но по другой причине — ${message}`);
        } else if (!expected && code) {
          problems.push(`  Не получилось: ${what}. База ответила: ${message}`);
          // Пока не проходит хорошая строка, отказы на плохие ничего не доказывают.
          break;
        }
      }
      return { problems: problems.length ? problems : null };
    }),
  );
}

/** Сначала факты: пока нет самой вещи, считать страницы рано. */
async function checkFactsAndPlans(task) {
  return withDb(WORK_DB, async (db) => {
    const problems = [];
    for (const sql of task.facts ?? []) {
      const { rows } = await db.query({ text: sql, rowMode: "array" });
      problems.push(...rows.filter(([problem]) => problem !== null).map(([problem]) => `  ${problem}`));
    }
    if (problems.length) return problems;
    for (const { what, sql, pages, slow } of task.plans ?? []) {
      const read = await countPages(db, sql);
      if (read > pages) problems.push(`  ${slow ?? `Запрос «${what}» ${tooManyPages(read, pages)}.`}`);
    }
    if (problems.length || !task.leftovers) return problems;
    const { rows } = await db.query({ text: task.leftovers, rowMode: "array" });
    return rows.map(([problem]) => `  ${problem}`);
  }).catch(describeError);
}

/** Сервер отвечает, работает на сохранённом коде и не застрял на прошлой утечке. */
async function whyServerIsNotReady() {
  if (!(await isServerUp())) return NO_SERVER;
  await waitForSavedCode();
  return (await isPoolDead()) ? POOL_IS_DEAD : null;
}

/** { skipped } | { problems: null | string[] } */
export async function checkTask(lesson, config, number, answerFile) {
  const task = config.tasks[number - 1];
  if (task.kind === "query" && !readAnswer(answerFile)) return { skipped: true };
  if (task.needs && (await checkTask(lesson, config, task.needs, answerFile)).problems) {
    return { problems: [`  Сначала закончите задание ${task.needs}: это задание опирается на его результат.`] };
  }
  if (task.ready) {
    const { rows } = await withDb(WORK_DB, (db) => db.query({ text: task.ready, rowMode: "array" }));
    if (rows[0]?.[0]) return { problems: [`  ${rows[0][0]}`] };
  }
  if (task.kind === "query") return checkQuery(lesson, task, number, answerFile);
  if (task.kind === "server") {
    const reason = await whyServerIsNotReady();
    const found = reason ? [reason] : await task.probe();
    return { problems: found.length ? found.map((problem) => `  ${problem}`) : null };
  }
  const problems = [];
  if (task.probe) problems.push(...(await task.probe(FILES)).map((problem) => `  ${problem}`));
  if (task.compare) problems.push(...((await checkState(task, config.after)).problems ?? []));
  // Правила — после таблиц: пока таблицы нет, пробные вставки только повторят ту же ошибку.
  if (task.rules && !problems.length) problems.push(...((await checkRules(task)).problems ?? []));
  if (!problems.length) problems.push(...(await checkFactsAndPlans(task)));
  return { problems: problems.length ? problems : null };
}
