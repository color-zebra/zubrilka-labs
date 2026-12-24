// Подключения к базе. Значения приходят строками, как их печатает psql: так их и сравниваем.
import pg from "pg";

/** Рабочая база; у самопроверки своя, чтобы не стереть базу ученика. */
export const WORK_DB = process.argv[2] === "selftest" ? "klyuch_selftest" : "klyuch";

const RAW = { getTypeParser: () => (value) => value };

/** Администратор базы нужен только для расширений, которые ученику ставить нельзя. */
export const ADMIN = { user: "postgres", password: "postgres" };

export async function connect(database = WORK_DB, options = {}) {
  const client = new pg.Client({ database, types: RAW, application_name: "lab", ...options });
  await client.connect();
  return client;
}

export async function withDb(database, work, options) {
  const client = await connect(database, options);
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** Удаляет базу вместе с чужими соединениями. Администратор — потому что в базе может работать автоочистка, а ученик её не остановит. */
export const dropDatabase = (name) => withDb("postgres", (db) => db.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`), ADMIN);

/** Результат последнего запроса, который вернул таблицу; в файле может быть несколько команд. */
export async function runQuery(client, sql) {
  const result = await client.query({ text: sql, rowMode: "array" });
  const results = Array.isArray(result) ? result : [result];
  return results.findLast((item) => item.fields?.length) ?? null;
}
