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

/** У практикумов разные базы: в первом ищут медленное, и она большая, во втором её копируют десятки раз, в третьем возвращают залоги, в четвёртом ломают и чинят, в пятом платят. */
const POINTS = {
  1: { template: "point", file: "init.sql" },
  2: { template: "point_design", file: "design.sql" },
  3: { template: "point_queues", file: "queues.sql" },
  4: { template: "point_attacks", file: "attacks.sql" },
  5: { template: "point_outside", file: "outside.sql" },
};

const describe = async (admin, name) =>
  (await admin.query("SELECT shobj_description(oid, 'pg_database') AS mark FROM pg_database WHERE datname = $1", [name])).rows[0]?.mark;

/** Рабочая база заново; в её описании — урок, на котором она открыта. */
export async function openDatabase(lesson, log = () => {}) {
  const { template, file } = POINTS[lesson[0]];
  const sql = readFileSync(`/lab/database/${file}`, "utf8");
  const mark = createHash("sha256").update(sql).digest("hex");
  await withDb(async (admin) => {
    // Самопроверка может идти в нескольких местах сразу: образец базы собирает кто-то один, остальные ждут.
    await admin.query("SELECT pg_advisory_lock(hashtext('point'))");
    if ((await describe(admin, template)) !== mark) {
      log("Собираю базу — это нужно один раз…");
      await admin.query(`DROP DATABASE IF EXISTS ${template} WITH (FORCE)`);
      await admin.query(`CREATE DATABASE ${template}`);
      await withDb((db) => db.query(sql), template);
      await withDb((db) => db.query("VACUUM ANALYZE"), template);
      // Отпечаток — последним: оборвалась сборка — в следующий раз начнём заново.
      await admin.query(`COMMENT ON DATABASE ${template} IS '${mark}'`);
    }
    await admin.query(`DROP DATABASE IF EXISTS ${WORK_DB} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${WORK_DB} TEMPLATE ${template} STRATEGY FILE_COPY`);
    await admin.query(`COMMENT ON DATABASE ${WORK_DB} IS '${lesson}'`);
  }, "postgres");
}

/** Своя копия образца на время работы: у каждого прогона тестов — собственная база. */
export async function withCopy(name, work) {
  const { template } = POINTS[2];
  const admin = (sql) => withDb((db) => db.query(sql), "postgres");
  await admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin(`CREATE DATABASE ${name} TEMPLATE ${template} STRATEGY FILE_COPY`);
  try {
    return await work(name);
  } finally {
    await admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  }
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
