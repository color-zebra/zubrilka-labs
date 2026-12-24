// Контрольные точки: база-шаблон под каждый урок собирается из шагов один раз, дальше рабочая база — её копия.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { withDb, WORK_DB } from "./db.mjs";

const STEPS = "/lab/steps";

function readCheckpoints() {
  const lines = readFileSync("/lab/checkpoints.tsv", "utf8").split("\n");
  return new Map(
    lines
      .filter((line) => line.trim() && !line.startsWith("#"))
      .map((line) => {
        const [lesson, steps = "", server = "-"] = line.split("\t");
        return [lesson.trim(), { steps: steps.split(" ").filter(Boolean), server: server.trim() }];
      }),
  );
}

export const checkpoints = readCheckpoints();

/** Уроки, которые открывает ученик. Остальные точки — «после последнего урока» — нужны только проверкам. */
export const lessons = [...checkpoints.keys()].filter((name) => /^\d-\d+$/.test(name));

function readSteps(lesson) {
  const files = readdirSync(STEPS);
  return checkpoints.get(lesson).steps.map((number) => {
    const file = files.find((name) => name.startsWith(`${number}_`));
    if (!file) throw new Error(`В steps/ нет шага ${number}, а checkpoints.tsv его ждёт.`);
    return { file, sql: readFileSync(`${STEPS}/${file}`, "utf8") };
  });
}

/** Имя шаблона; собирает его, если ещё нет или шаги изменились. */
export async function ensureTemplate(lesson, log = () => {}) {
  const name = `point_${lesson.replaceAll("-", "_")}`;
  const steps = readSteps(lesson);
  const fingerprint = createHash("sha256").update(JSON.stringify(steps)).digest("hex");

  await withDb("postgres", async (admin) => {
    const { rows } = await admin.query(
      "SELECT shobj_description(oid, 'pg_database') AS mark FROM pg_database WHERE datname = $1",
      [name],
    );
    if (rows[0]?.mark === fingerprint) return;

    log("Собираю контрольную точку — это нужно один раз…");
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${name}`);
    await withDb(name, async (db) => {
      for (const { file, sql } of steps) {
        try {
          await db.query(sql);
        } catch (error) {
          throw new Error(`Шаг ${file}: ${error.message}`, { cause: error });
        }
      }
      await db.query("VACUUM ANALYZE");
    });
    // Отпечаток — последним: оборвалась сборка — в следующий раз начнём заново.
    await admin.query(`COMMENT ON DATABASE ${name} IS '${fingerprint}'`);
  });
  return name;
}

/** Пересоздаёт рабочую базу из шаблона урока и запоминает урок в описании базы. */
export async function openCheckpoint(lesson, log) {
  const template = await ensureTemplate(lesson, log);
  await withDb("postgres", async (admin) => {
    await admin.query(`DROP DATABASE IF EXISTS ${WORK_DB} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${WORK_DB} TEMPLATE ${template}`);
    await admin.query(`COMMENT ON DATABASE ${WORK_DB} IS '${lesson}'`);
  });
}

export async function currentLesson() {
  return withDb("postgres", async (admin) => {
    const { rows } = await admin.query(
      "SELECT shobj_description(oid, 'pg_database') AS lesson FROM pg_database WHERE datname = $1",
      [WORK_DB],
    );
    return checkpoints.has(rows[0]?.lesson) ? rows[0].lesson : null;
  });
}
