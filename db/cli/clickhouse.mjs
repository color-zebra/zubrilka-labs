// Задания для ClickHouse: файл .sql, но выполняет его ClickHouse. Транзакций в нём нет, поэтому запрос на изменённых
// данных проверяем в отдельной маленькой базе.
import { explainDifference, forgotOrder, plural } from "./compare.mjs";
import { WORK_DB } from "./db.mjs";
import { printTable } from "./print.mjs";
import { splitStatements, withClickHouse } from "./stores.mjs";

const CHECK_DB = `${WORK_DB}_check`;
const isQuery = (sql) => /^\s*(with|select|show|describe|desc|explain)\b/i.test(sql.replace(/\/\*[\s\S]*?\*\/|--.*$/gm, ""));

/** Ответ запроса в том же виде, что у Postgres, и сколько строк он прочитал. */
export async function queryClickHouse(client, sql) {
  const response = await client.query({ query: sql.replace(/;\s*$/, ""), format: "JSONCompact" });
  const { meta, data, statistics } = await response.json();
  const numeric = meta.map(({ type }) => /Int|Float|Decimal/.test(type));
  return {
    fields: meta.map(({ name }, i) => ({ name, dataTypeID: numeric[i] ? 1700 : 25 })),
    // Дробные считаются не до последнего знака одинаково: шести знаков после точки хватает.
    rows: data.map((row) => row.map((value, i) => (value === null ? null : numeric[i] ? String(Number(Number(value).toFixed(6))) : String(value)))),
    read: statistics.rows_read,
  };
}

/** Команды файла по очереди; ответ — последняя таблица. */
async function runFile(client, sql, onStep = () => {}) {
  let result = null;
  for (const statement of splitStatements(sql)) {
    if (!isQuery(statement)) {
      await client.command({ query: statement });
      onStep(null);
      continue;
    }
    result = await queryClickHouse(client, statement);
    onStep(result);
  }
  return result;
}

// Первая строка ответа: дальше ClickHouse печатает свою версию и адрес страницы с кодами.
const describe = (error) => `  ClickHouse ответил ошибкой: ${error.message.split("\n")[0].slice(0, 300)}`;

export const runClickHouseFile = (sql) =>
  withClickHouse(async (client) => {
    try {
      await runFile(client, sql, (result) => {
        if (!result) return console.log("Готово.");
        printTable(result);
        console.log(`прочитано строк: ${result.read.toLocaleString("ru-RU")}`);
      });
      return true;
    } catch (error) {
      console.log(describe(error).trim());
      return false;
    }
  });

/** Копии таблиц в отдельной базе: устроены как у ученика, строки — только по условию. Работа ученика не меняется.
 *  rest — остальные таблицы видны там же как есть: верный запрос может взять и ту, которой нет в эталоне. */
async function onCopy(client, copy, work, { rest = false } = {}) {
  await client.command({ query: `DROP DATABASE IF EXISTS ${CHECK_DB} SYNC` });
  try {
    await client.command({ query: `CREATE DATABASE ${CHECK_DB}` });
    for (const [table, condition] of Object.entries(copy)) {
      await client.command({ query: `CREATE TABLE ${CHECK_DB}.${table} AS ${WORK_DB}.${table}` });
      await client.command({ query: `INSERT INTO ${CHECK_DB}.${table} SELECT * FROM ${WORK_DB}.${table} WHERE ${condition}` });
    }
    if (rest) {
      const { rows } = await queryClickHouse(client, `SELECT name FROM system.tables WHERE database = '${WORK_DB}' AND name NOT LIKE '.%'`);
      for (const [table] of rows.filter(([name]) => !(name in copy))) {
        await client.command({ query: `CREATE VIEW ${CHECK_DB}.\`${table}\` AS SELECT * FROM ${WORK_DB}.\`${table}\`` });
      }
    }
    return await withClickHouse(work, CHECK_DB);
  } finally {
    await client.command({ query: `DROP DATABASE IF EXISTS ${CHECK_DB} SYNC` });
  }
}

/** Факты о таблицах ученика: запросы возвращают текст замечания. trials — то же на копии, куда вставлены пробные строки.
 *  Потом — сколько строк читают запросы сайта. */
async function checkState(client, task) {
  const problems = [];
  for (const sql of task.facts ?? []) {
    const { rows } = await queryClickHouse(client, sql);
    problems.push(...rows.map(([problem]) => `  ${problem}`));
    if (problems.length) return problems;
  }
  for (const { sql, fact } of task.trials ?? []) {
    const { rows } = await onCopy(client, task.copy, async (copy) => {
      for (const statement of splitStatements(sql)) await copy.command({ query: statement });
      return queryClickHouse(copy, fact);
    });
    if (rows.length) return rows.map(([problem]) => `  ${problem}`);
  }
  for (const { what, sql, read } of task.reads ?? []) {
    const result = await queryClickHouse(client, sql);
    if (result.read > read) problems.push(`  Запрос «${what}» прочитал ${plural(result.read, "строку", "строки", "строк")}, а хватает ${read}.`);
  }
  return problems.length ? problems : null;
}

/** Известная ошибка: ответ совпал с ответом неверного запроса из traps — объясняем именно её. Ловушка — запрос, а не
 *  записанное число: данные поменяются, а она останется верной. */
async function explainTrap(client, task, solution, mine) {
  if (!mine) return null;
  for (const { sql, say } of task.traps ?? []) {
    if (!explainDifference(mine, await runFile(client, typeof sql === "function" ? sql(solution) : sql), { ...task, ordered: false })) return say.trim().split("\n").map((line) => `  ${line.trim()}`);
  }
  return null;
}

async function checkQuery(client, task, solution, answer) {
  const compare = async (database) => {
    const expected = await runFile(database, solution);
    const mine = await runFile(database, answer);
    return { problems: explainDifference(mine, expected, { ...task, secret: Boolean(task.traps) }), read: mine?.read, mine };
  };
  const { problems, read, mine } = await compare(client);
  if (problems) return (await explainTrap(client, task, solution, mine)) ?? problems;
  if (task.read && read > task.read) {
    return [`  Ответ верный, но запрос прочитал ${plural(read, "строку", "строки", "строк")}, а хватает ${task.read}. ${task.readHint}`];
  }
  for (const { what, sql } of task.variants ?? []) {
    const other = await onCopy(client, task.copy, async (copy) => {
      for (const statement of splitStatements(sql)) await copy.command({ query: statement });
      const result = await compare(copy);
      return result.problems && task.traps ? { problems: (await explainTrap(copy, task, solution, result.mine)) ?? ["  Проверили на копии, ваши данные не менялись. На копии вышло вот что.", ...result.problems] } : result;
    }, { rest: Boolean(task.traps) });
    if (other.problems) return [`  На нынешних данных ответ сошёлся, но если ${what}, запрос ошибётся.`, ...other.problems];
  }
  return forgotOrder(task, answer);
}

export const checkClickHouse = (task, solution, answer) =>
  withClickHouse((client) => (task.facts || task.reads ? checkState(client, task) : checkQuery(client, task, solution, answer))).catch((error) => [describe(error)]);
