// Контрольные точки. У первого практикума своя база-шаблон под каждый урок: она собирается из шагов один раз, дальше рабочая
// база — её копия. У второго шаблон один, с большим набором; рабочая база — его копия, к которой применили шаги точки.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { ADMIN, dropDatabase, withDb, WORK_DB } from "./db.mjs";
import { parseCommands } from "./redis.mjs";
import { missingStores, runClickHouse, stores, withClickHouse, withMongo, withRedis } from "./stores.mjs";

const STEPS = "/lab/steps";

function readCheckpoints() {
  const lines = readFileSync("/lab/checkpoints.tsv", "utf8").split("\n");
  return new Map(
    lines
      .filter((line) => line.trim() && !line.startsWith("#"))
      .map((line) => {
        const [lesson, base, steps, server, stores = "-"] = line.split("\t").map((cell) => cell.trim());
        return [
          lesson,
          { base: base === "-" ? null : base, steps: steps.split(" ").filter(Boolean), server: server === "-" ? [] : server.split(" "), stores: stores === "-" ? [] : stores.split(" ") },
        ];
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

/** Шаги для других баз: *.redis, *.clickhouse.sql, *.clickhouse.mjs и *.mongo.mjs. Данные они берут из уже готовой базы Postgres. */
async function applyToStore(database, file, sql) {
  if (file.endsWith(".redis")) {
    return withRedis(async (client) => {
      for (const command of parseCommands(sql)) await client.sendCommand(command);
    });
  }
  if (file.endsWith(".clickhouse.sql")) return withClickHouse((client) => runClickHouse(client, sql.replaceAll("{{db}}", database)));
  const { default: apply } = await import(`${STEPS}/${file}`);
  if (file.endsWith(".clickhouse.mjs")) return withClickHouse((clickhouse) => apply({ clickhouse }));
  return withDb(database, (postgres) => withMongo((mongo) => apply({ postgres, mongo })));
}

/** Шаг *.admin.sql выполняет администратор, а *.broken.sql обязан сорваться: он оставляет в базе след ошибки. */
async function applySteps(database, lesson) {
  for (const { file, sql } of readSteps(lesson)) {
    const broken = file.endsWith(".broken.sql");
    try {
      if (/\.(clickhouse\.sql|clickhouse\.mjs|mongo\.mjs|redis)$/.test(file)) await applyToStore(database, file, sql);
      else await withDb(database, (db) => db.query(sql), file.endsWith(".admin.sql") ? ADMIN : undefined);
    } catch (error) {
      if (broken) continue;
      throw new Error(`Шаг ${file}: ${error.message}`, { cause: error });
    }
    if (broken) throw new Error(`Шаг ${file} должен был сорваться, но выполнился.`);
  }
}

/** Имя шаблона; собирает его, если ещё нет или шаги изменились. */
export async function ensureTemplate(lesson, log = () => {}) {
  const { base } = checkpoints.get(lesson);
  if (base) return ensureTemplate(base, log);

  const name = `point_${lesson.replaceAll("-", "_")}`;
  const fingerprint = createHash("sha256").update(JSON.stringify(readSteps(lesson))).digest("hex");

  await withDb("postgres", async (admin) => {
    const { rows } = await admin.query(
      "SELECT shobj_description(oid, 'pg_database') AS mark FROM pg_database WHERE datname = $1",
      [name],
    );
    if (rows[0]?.mark === fingerprint) return;

    log(
      lesson === "big"
        ? "Собираю большой набор: почти два миллиона броней. Это нужно один раз и займёт минуту-другую…"
        : "Собираю контрольную точку — это нужно один раз…",
    );
    await dropDatabase(name);
    await admin.query(`CREATE DATABASE ${name}`);
    await applySteps(name, lesson);
    await withDb(name, (db) => db.query("VACUUM ANALYZE"));
    // Отпечаток — последним: оборвалась сборка — в следующий раз начнём заново.
    await admin.query(`COMMENT ON DATABASE ${name} IS '${fingerprint}'`);
  });
  return name;
}

export class MissingStores extends Error {
  constructor(lesson, missing) {
    const names = { redis: "Redis", mongo: "MongoDB", clickhouse: "ClickHouse" };
    super(`Уроку нужны ещё базы, а они не отвечают: ${missing.map((name) => names[name]).join(", ")}. Поднимите их: docker compose --profile ${lesson} up -d --wait`);
  }
}

/** Пересоздаёт рабочую базу из шаблона урока и запоминает урок в описании базы. */
export async function openCheckpoint(lesson, log = () => {}) {
  const point = checkpoints.get(lesson);
  const missing = await missingStores(point.stores);
  if (missing.length > 0) throw new MissingStores(lesson, missing);
  const template = await ensureTemplate(lesson, log);
  await dropDatabase(WORK_DB);
  for (const name of point.stores) await stores[name].clear();
  if (point.stores.includes("clickhouse")) log("Переношу данные в ClickHouse: обычно полминуты…");
  await withDb("postgres", async (admin) => {
    // Файлы копируются целиком: для большого набора это быстрее и не раздувает журнал.
    await admin.query(`CREATE DATABASE ${WORK_DB} TEMPLATE ${template} STRATEGY FILE_COPY`);
    if (point.base) {
      await applySteps(WORK_DB, lesson);
      await withDb(WORK_DB, (db) => db.query("SELECT pg_stat_statements_reset()"));
    }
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
