// База «Ключа»: маленькая, собирается один раз и дальше копируется из шаблона за секунду.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { WORK_DB } from "./world.mjs";

pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export async function connect(database = WORK_DB) {
  const client = new pg.Client({ database, application_name: "lab" });
  await client.connect();
  return client;
}

export async function withDb(work, database) {
  const client = await connect(database);
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

export const query = (sql, values) => withDb(async (db) => (await db.query(sql, values)).rows);

const SQL = readFileSync("/lab/database/init.sql", "utf8");
const MARK = createHash("sha256").update(SQL).digest("hex");
const TEMPLATE = "point";

const describe = async (admin, name) =>
  (await admin.query("SELECT shobj_description(oid, 'pg_database') AS mark FROM pg_database WHERE datname = $1", [name])).rows[0]?.mark;

/** Рабочая база заново; в её описании — урок, на котором она открыта. */
export async function openDatabase(lesson, log = () => {}) {
  await withDb(async (admin) => {
    if ((await describe(admin, TEMPLATE)) !== MARK) {
      log("Собираю базу — это нужно один раз…");
      await admin.query(`DROP DATABASE IF EXISTS ${TEMPLATE} WITH (FORCE)`);
      await admin.query(`CREATE DATABASE ${TEMPLATE}`);
      await withDb((db) => db.query(SQL), TEMPLATE);
      await withDb((db) => db.query("VACUUM ANALYZE"), TEMPLATE);
      // Отпечаток — последним: оборвалась сборка — в следующий раз начнём заново.
      await admin.query(`COMMENT ON DATABASE ${TEMPLATE} IS '${MARK}'`);
    }
    await admin.query(`DROP DATABASE IF EXISTS ${WORK_DB} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${WORK_DB} TEMPLATE ${TEMPLATE} STRATEGY FILE_COPY`);
    await admin.query(`COMMENT ON DATABASE ${WORK_DB} IS '${lesson}'`);
  }, "postgres");
}

export const currentLesson = () => withDb((admin) => describe(admin, WORK_DB), "postgres");

/** Запирает таблицу на время работы: всякий, кто к ней придёт, ждёт. Так проверка делает базу медленной, когда ей нужно. */
export async function whileLocked(table, work) {
  const db = await connect();
  try {
    await db.query("BEGIN");
    await db.query(`LOCK TABLE ${table} IN ACCESS EXCLUSIVE MODE`);
    let open = true;
    const unlock = async () => {
      if (open) await db.query("ROLLBACK");
      open = false;
    };
    const result = await work(unlock);
    await unlock();
    return result;
  } finally {
    await db.end();
  }
}

/** Подменяет таблицу на время работы: всякий запрос к ней длится несколько секунд. Замков нет, база просто долго считает. */
export async function whileSlow(table, work) {
  await query(`ALTER TABLE ${table} RENAME TO ${table}_quick`);
  await query(`CREATE VIEW ${table} AS SELECT t.* FROM ${table}_quick AS t, (SELECT pg_sleep(6)) AS pause`);
  try {
    return await work();
  } finally {
    await query(`DROP VIEW ${table}`);
    await query(`ALTER TABLE ${table}_quick RENAME TO ${table}`);
  }
}

/** Чем сейчас занята база по просьбе сервера. */
export const serverQueries = () =>
  query(
    `SELECT pid, state, query, extract(epoch FROM now() - query_start) * 1000 AS ms FROM pg_stat_activity
     WHERE datname = current_database() AND application_name <> 'lab' AND backend_type = 'client backend'`,
  );
