// Проверка заданий. Виды:
// - query: сравнить ответ с эталоном; с pages — ещё и сколько страниц прочитал запрос. Если есть probe, команда что-то
//   меняет: эталон и ответ выполняются на одинаковых данных (given), и сравниваются не они, а то, что показал probe;
// - state: что стало с базой. compare — сравнить таблицы с точкой следующего урока, rules — вставить хорошие и плохие
//   строки, facts — запросы, которые возвращают текст замечания, plans — чужие запросы и предел страниц,
//   leftovers — как facts, но после plans. Команду, которая верно сработала случайно, выдаёт её файл: replay выполняет его
//   ещё раз на других данных, notes ищет в нём то, чего по базе уже не видно;
// - race у задания query: команда выполняется, пока соседняя транзакция держит ту же строку и вот-вот подтвердит;
// - server: как отвечает сервер «Ключа», запросы пишет сама проверка (probe — функция);
// - redis, mongo, clickhouse, script: то же самое для других баз, подробности — в redis.mjs, mongo.mjs, clickhouse.mjs и loader.mjs.
// После query и state база остаётся прежней.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { checkpoints, ensureTemplate, MissingStores } from "./checkpoints.mjs";
import { checkClickHouse } from "./clickhouse.mjs";
import { explainDifference, forgotOrder, plural } from "./compare.mjs";
import { runQuery, withDb, WORK_DB } from "./db.mjs";
import { isPoolDead, POOL_IS_DEAD, serverTrouble, waitForSavedCode } from "./http.mjs";
import { checkLoader } from "./loader.mjs";
import { checkMongo } from "./mongo.mjs";
import { checkRace } from "./race.mjs";
import { checkRedis } from "./redis.mjs";
import { missingStores } from "./stores.mjs";

/** Папка с файлами ученика; у самопроверки своя. */
export const FILES = WORK_DB === "klyuch" ? "/lab/workspace" : "/selftest/files";

export async function loadLesson(lesson) {
  const file = `/lab/lessons/${lesson}/lesson.mjs`;
  return existsSync(file) ? (await import(file)).default : null;
}

/** Готовые файлы урока: start кладёт их рядом с заготовками. */
export const lessonFiles = (lesson) => `/lab/lessons/${lesson}/files`;

/** Эталон: 1.sql, а в других заданиях 1.ts, 1.js, 1.mjs или 1.redis. */
export function solutionFile(lesson, task) {
  const dir = `/lab/lessons/${lesson}/solutions`;
  const name = readdirSync(dir).find((file) => file.startsWith(`${task}.`));
  return `${dir}/${name ?? `${task}.sql`}`;
}

const LANGUAGES = { redis: { type: "redis", comment: "#" }, mongo: { type: "js", comment: "//" }, script: { type: "mjs", comment: "//" } };

/** На каком языке пишут ответ: расширение файла и знак комментария. */
export const languageOf = (task) => LANGUAGES[task.kind] ?? { type: "sql", comment: "--" };

/** Файл проверяют не по тексту, а по следу в базе: его надо сначала выполнить. */
export const looksAtBase = (task) => task.kind === "state" || Boolean(task.state ?? task.facts ?? task.reads);

const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--.*$/gm, "");
const COMMENTS = { sql: /--.*$/gm, redis: /^\s*#.*$/gm, js: /^\s*\/\/.*$/gm, mjs: /^\s*\/\/.*$/gm };

/** Файл ученика; если в нём одни комментарии — пустая строка. */
export function readAnswer(file) {
  if (!existsSync(file)) return "";
  const text = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  const type = file.slice(file.lastIndexOf(".") + 1);
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(COMMENTS[type], "").trim() ? text : "";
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

/** Слово в начале команды: END в середине запроса закрывает CASE и транзакции не касается. */
const managesTransaction = (sql) => /(^|;)\s*(begin|start|commit|rollback|abort|end)\b/i.test(withoutComments(sql));

async function checkQuery(lesson, task, number, answerFile) {
  const answer = readAnswer(answerFile);
  if (managesTransaction(answer)) return { problems: ["  Уберите BEGIN, COMMIT и ROLLBACK: здесь нужен только сам запрос."] };
  const solution = readFileSync(solutionFile(lesson, number), "utf8");
  const result = await withDb(WORK_DB, (db) =>
    rollingBack(db, async () => {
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
      const problems = explainDifference(mine, expected, task) ?? (await checkOnOtherData(db, task, solution, answer)) ?? forgotOrder(task, answer);
      if (problems || !task.pages) return { problems };
      const pages = await countPages(db, answer);
      if (pages === null) return { problems: ["  Ответ верный. Оставьте в файле один запрос, чтобы посчитать его страницы."] };
      return { problems: pages > task.pages ? [`  Ответ верный, но запрос ${tooManyPages(pages, task.pages)}. ${task.pagesHint}`] : null };
    }),
  );
  if (result.problems || !task.race) return result;
  return { problems: await checkRace({ given: task.given, probe: task.probe, ...task.race }, solution, answer) };
}

/** Команда уже выполнена и результат верный. Её файл выполняем ещё раз, на других данных и с откатом. */
async function checkFile(lesson, task, number, answerFile) {
  const answer = readAnswer(answerFile);
  // Команду могли набрать прямо в консоли: тогда проверять нечего.
  if (!answer) return [];
  const note = (task.notes ?? []).find(({ when, unless }) => when.test(withoutComments(answer)) && !unless?.test(withoutComments(answer)));
  if (note) return [`  ${note.problem}`];
  // С BEGIN и COMMIT файл повторять нельзя: пробные данные остались бы в базе.
  if (!task.replay || managesTransaction(answer)) return [];
  const solution = readFileSync(solutionFile(lesson, number), "utf8");
  return (await withDb(WORK_DB, (db) => rollingBack(db, () => checkEffect(db, task.replay, solution, answer).catch(describeError)))) ?? [];
}

const tableExists = (table) =>
  withDb(WORK_DB, async (db) => (await db.query("SELECT to_regclass($1) IS NOT NULL AS found", [`public.${table}`])).rows[0].found === "t");

async function checkState(task, after) {
  const reference = await ensureTemplate(after);
  const problems = [];
  for (const { what, sql, table, columns } of task.compare) {
    if (table && !(await tableExists(table))) {
      problems.push(`  Таблицы ${table} пока нет.`);
      break;
    }
    const expected = await withDb(reference, (db) => runQuery(db, sql));
    try {
      const difference = explainDifference(await withDb(WORK_DB, (db) => runQuery(db, sql)), expected, { columns });
      if (difference) problems.push(`  ${what}:`, ...difference);
    } catch (error) {
      problems.push(`  ${what}:`, ...describeError(error));
    }
  }
  return { problems: problems.length ? problems : null };
}

/** Отказы, которые база объясняет слишком коротко. */
const EXPLAINED = { "428C9": "этот столбец не принимает готовый номер. Вместо GENERATED ALWAYS нужно GENERATED BY DEFAULT" };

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
          problems.push(`  ${what}: база отказала, но по другой причине — ${EXPLAINED[code] ?? message}`);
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
      // Чего-то нет — и следующий факт об этом же споткнётся ошибкой: хватит первого замечания.
      const { rows } = await db.query({ text: sql, rowMode: "array" }).catch((error) => {
        if (problems.length) return { rows: [] };
        throw error;
      });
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
  await waitForSavedCode();
  const trouble = await serverTrouble();
  if (trouble) return trouble;
  return (await isPoolDead()) ? POOL_IS_DEAD : null;
}

/** Задания о других базах: эталон и ответ — тексты файлов. */
function checkOtherBase(task, solution, answerFile) {
  if (task.kind === "script") return checkLoader(answerFile);
  const check = { redis: checkRedis, mongo: checkMongo, clickhouse: checkClickHouse }[task.kind];
  return check(task, readFileSync(solution, "utf8"), readAnswer(answerFile));
}

/** Файл прошлого задания лежит рядом. */
const neededFile = (answerFile, config, number) =>
  `${answerFile.slice(0, answerFile.lastIndexOf("/"))}/${number}.${languageOf(config.tasks[number - 1]).type}`;

/** { skipped } | { problems: null | string[] } */
export async function checkTask(lesson, config, number, answerFile, { trustNeeds = false } = {}) {
  const task = config.tasks[number - 1];
  if (task.kind !== "server" && !looksAtBase(task) && !readAnswer(answerFile)) return { skipped: true };
  const missing = await missingStores(checkpoints.get(lesson).stores);
  if (missing.length) return { problems: [`  ${new MissingStores(lesson, missing).message}`] };
  if (task.needs && !trustNeeds) {
    // Задания о сервере меняют один и тот же код: ошибка нового задания могла сломать прошлое, поэтому показываем причину.
    const { problems } = await checkTask(lesson, config, task.needs, neededFile(answerFile, config, task.needs));
    if (problems) return { problems: [`  Это задание опирается на задание ${task.needs}, а его проверка сейчас не проходит:`, ...problems] };
  }
  if (task.ready) {
    const { rows } = await withDb(WORK_DB, (db) => db.query({ text: task.ready, rowMode: "array" }));
    if (rows[0]?.[0]) return { problems: [`  ${rows[0][0]}`] };
  }
  if (task.kind === "query") return checkQuery(lesson, task, number, answerFile);
  if (["redis", "mongo", "clickhouse", "script"].includes(task.kind)) return { problems: await checkOtherBase(task, solutionFile(lesson, number), answerFile) };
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
  if (!problems.length) problems.push(...(await checkFile(lesson, task, number, answerFile)));
  return { problems: problems.length ? problems : null };
}
