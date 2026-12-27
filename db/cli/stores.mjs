// Базы третьего практикума: Redis, MongoDB и ClickHouse. У ученика и у самопроверки в каждой своё место.
import { ClickHouseLogLevel, createClient as createClickHouse } from "@clickhouse/client";
import { MongoClient } from "mongodb";
import { createClient as createRedis } from "redis";
import { WORK_DB } from "./db.mjs";

const REDIS_DB = WORK_DB === "klyuch" ? 0 : 1;

/** shift = 2 — соседняя база Redis: в ней работают проверки, которые начинают с пустого места. */
export async function withRedis(work, shift = 0) {
  const client = createRedis({ RESP: 2, url: process.env.REDIS_URL, database: REDIS_DB + shift, socket: { connectTimeout: 2000, reconnectStrategy: false } });
  client.on("error", () => {});
  await client.connect();
  try {
    return await work(client);
  } finally {
    client.destroy();
  }
}

export async function withMongo(work) {
  const client = new MongoClient(process.env.MONGO_URL, { serverSelectionTimeoutMS: 2000 });
  try {
    return await work(client.db(WORK_DB));
  } finally {
    await client.close();
  }
}

export async function withClickHouse(work, database = WORK_DB) {
  const client = createClickHouse({
    url: process.env.CLICKHOUSE_URL,
    database,
    request_timeout: 120_000,
    // Об ошибке скажем сами и коротко.
    log: { level: ClickHouseLogLevel.OFF },
    clickhouse_settings: { wait_end_of_query: 1 },
  });
  try {
    return await work(client);
  } finally {
    await client.close();
  }
}

/** Команды ClickHouse в файле разделяет точка с запятой; клиент выполняет их по одной. В кавычках и в комментарии она не в счёт. */
export function splitStatements(sql) {
  const statements = [];
  let start = 0;
  for (const { 0: token, index } of sql.matchAll(/'(?:[^'\\]|\\.|'')*'|"[^"]*"|`[^`]*`|--[^\n]*|\/\*[\s\S]*?\*\/|;/g)) {
    if (token !== ";") continue;
    statements.push(sql.slice(start, index));
    start = index + 1;
  }
  statements.push(sql.slice(start));
  return statements.filter((statement) => statement.replace(/\/\*[\s\S]*?\*\/|--.*$/gm, "").trim());
}

export async function runClickHouse(client, sql) {
  for (const query of splitStatements(sql)) await client.command({ query });
}

/** ping — отвечает ли; clear — забыть всё, что было в прошлом уроке. */
export const stores = {
  redis: {
    ping: () => withRedis((client) => client.ping()),
    clear: () =>
      withRedis(async (client) => {
        await client.flushDb();
        // Проверка урока 3-5 ненадолго запрещает удалять ключи. Прервали её посередине — возвращаем право.
        await client.sendCommand(["ACL", "SETUSER", "default", "+@all"]);
      }),
  },
  mongo: {
    ping: () => withMongo((db) => db.command({ ping: 1 })),
    clear: () => withMongo((db) => db.dropDatabase()),
  },
  clickhouse: {
    ping: () => withClickHouse((client) => client.query({ query: "SELECT 1" }), "default"),
    clear: () =>
      withClickHouse(async (client) => {
        await client.command({ query: `DROP DATABASE IF EXISTS ${WORK_DB} SYNC` });
        await client.command({ query: `CREATE DATABASE ${WORK_DB}` });
      }, "default"),
  },
};

/** Каких баз урока сейчас нет. */
export async function missingStores(names) {
  const missing = [];
  for (const name of names) await stores[name].ping().catch(() => missing.push(name));
  return missing;
}
