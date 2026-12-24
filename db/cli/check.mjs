// Проверка заданий. Виды: query — сравнить ответ с эталоном; state — сравнить таблицы с точкой следующего урока;
// rules — вставить хорошие и плохие строки и посмотреть, что скажет база; у state бывает и то и другое.
// База после проверки не меняется.
import { existsSync, readFileSync } from "node:fs";
import { ensureTemplate } from "./checkpoints.mjs";
import { explainDifference } from "./compare.mjs";
import { runQuery, withDb, WORK_DB } from "./db.mjs";

export async function loadLesson(lesson) {
  const file = `/lab/lessons/${lesson}/lesson.mjs`;
  return existsSync(file) ? (await import(file)).default : null;
}

/** Готовые файлы урока: start кладёт их рядом с заготовками. */
export const lessonFiles = (lesson) => `/lab/lessons/${lesson}/files`;

export const solutionFile = (lesson, task) => `/lab/lessons/${lesson}/solutions/${task}.sql`;

/** Файл ученика без комментариев; пустая заготовка — пустая строка. */
export function readAnswer(file) {
  if (!existsSync(file)) return "";
  const sql = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  return sql.replace(/^\s*--.*$/gm, "").trim() ? sql : "";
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

async function checkQuery(lesson, task, number, answerFile) {
  const answer = readAnswer(answerFile);
  if (!answer) return { skipped: true };
  if (/^\s*(begin|commit|rollback|end)\b/im.test(answer.replace(/--.*$/gm, ""))) {
    return { problems: ["  Уберите BEGIN, COMMIT и ROLLBACK: здесь нужен только сам запрос."] };
  }
  return withDb(WORK_DB, (db) =>
    rollingBack(db, async () => {
      let expected;
      try {
        expected = await runQuery(db, readFileSync(solutionFile(lesson, number), "utf8"));
      } catch (error) {
        return { problems: ["  Этому заданию не хватает таблиц из предыдущих заданий урока.", ...describeError(error)] };
      }
      let mine;
      try {
        mine = await runQuery(db, answer);
      } catch (error) {
        return { problems: describeError(error) };
      }
      return { problems: explainDifference(mine, expected, task) };
    }),
  );
}

async function checkState(task, after) {
  const reference = await ensureTemplate(after);
  const problems = [];
  for (const { what, sql } of task.compare) {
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
        } else if (!expected && code) problems.push(`  Не получилось: ${what}. База ответила: ${message}`);
      }
      return { problems: problems.length ? problems : null };
    }),
  );
}

/** { skipped } | { problems: null | string[] } */
export async function checkTask(lesson, config, number, answerFile) {
  const task = config.tasks[number - 1];
  if (task.kind === "query") return checkQuery(lesson, task, number, answerFile);
  const problems = [];
  if (task.compare) problems.push(...((await checkState(task, config.after)).problems ?? []));
  // Правила — после таблиц: пока таблицы нет, пробные вставки только повторят ту же ошибку.
  if (task.rules && !problems.length) problems.push(...((await checkRules(task)).problems ?? []));
  return { problems: problems.length ? problems : null };
}
