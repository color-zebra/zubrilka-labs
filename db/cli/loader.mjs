// Задание «загрузить файл в ClickHouse»: файл ученика экспортирует load(client, rows). Проверка подаёт ему строки по одной
// и смотрит, сколько вставок он сделал и все ли строки дошли.
import { copyFileSync, rmSync } from "node:fs";
import { plural } from "./compare.mjs";
import { queryClickHouse } from "./clickhouse.mjs";
import { withClickHouse } from "./stores.mjs";

const TOTAL = 25_300;
const MOST_ROWS = 10_000;
// Держать в памяти можно и чуть больше пачки: строку прочитали, а прошлая пачка ещё не ушла.
const MOST_WAITING = 2 * MOST_ROWS;
const TABLE = "old_events";

/** onRow вызывается на каждой прочитанной строке: так видно, сколько их ученик держит в памяти. */
async function* readRows(onRow) {
  for (let n = 1; n <= TOTAL; n += 1) {
    onRow();
    yield { at: `2029-05-${String(1 + (n % 31)).padStart(2, "0")} 12:00:00`, kind: n % 7 === 0 ? "form" : "view", visitor: n, apartment_id: 1 + ((n * 7919) % 30_000) };
  }
}

/** Node запоминает прочитанный модуль, поэтому каждый раз читаем копию с новым именем. */
async function readLoad(file) {
  const copy = `/tmp/load-${Date.now()}-${Math.random()}.mjs`;
  copyFileSync(file, copy);
  try {
    return (await import(copy)).load;
  } finally {
    rmSync(copy);
  }
}

class Enough extends Error {}

/** Запускает load; stopWhen решает, что пора прервать: построчная загрузка шла бы больше часа. */
async function tryLoad(client, file, stopWhen) {
  await client.command({ query: `DROP TABLE IF EXISTS ${TABLE} SYNC` });
  await client.command({
    query: `CREATE TABLE ${TABLE} (at DateTime, kind LowCardinality(String), visitor UInt32, apartment_id UInt32) ENGINE = MergeTree ORDER BY (kind, at)`,
  });
  const sizes = [];
  let waiting = 0;
  let mostWaiting = 0;
  const counting = {
    insert: async (options) => {
      if (stopWhen(sizes)) throw new Enough();
      sizes.push(options.values.length);
      mostWaiting = Math.max(mostWaiting, waiting);
      waiting -= options.values.length;
      return client.insert(options);
    },
  };
  const started = Date.now();
  let stopped = false;
  try {
    const load = await readLoad(file);
    if (typeof load !== "function") throw new Error("В файле нет функции load, которая экспортируется.");
    await load(counting, readRows(() => (waiting += 1)));
  } catch (error) {
    if (!(error instanceof Enough)) throw error;
    stopped = true;
  }
  const time = Date.now() - started;
  const { rows } = await queryClickHouse(client, `SELECT count(), uniqExact(visitor) FROM ${TABLE}`);
  return { sizes, stopped, time, mostWaiting, rows: Number(rows[0][0]), different: Number(rows[0][1]) };
}

export const runLoader = (file) =>
  withClickHouse(async (client) => {
    const started = Date.now();
    try {
      const { sizes, stopped, time, rows } = await tryLoad(client, file, () => Date.now() - started > 10_000);
      console.log(`строк в файле:     ${TOTAL}`);
      console.log(`загружено:         ${rows}`);
      console.log(`вставок:           ${sizes.length}`);
      if (stopped) console.log(`Прошло десять секунд, дальше ждать не станем: весь файл занял бы минут ${Math.round((time / rows) * TOTAL / 60_000)}.`);
      else console.log(`время:             ${(time / 1000).toFixed(1)} с`);
      return !stopped;
    } catch (error) {
      console.log(`Загрузка сорвалась: ${error.message.split("\n")[0]}`);
      return false;
    }
  });

export const checkLoader = (file) =>
  withClickHouse(async (client) => {
    try {
      const { sizes, stopped, rows, different, mostWaiting } = await tryLoad(client, file, (done) => done.length >= 30);
      if (stopped) return [`  Сделано уже ${plural(sizes.length, "вставка", "вставки", "вставок")}, а загружено только ${rows} из ${TOTAL}. Вставляйте пачками.`];
      if (Math.max(...sizes, 0) > MOST_ROWS) return [`  Одна из пачек — ${Math.max(...sizes)} строк. Настоящий файл в память так не поместится: не больше ${MOST_ROWS} за раз.`];
      if (mostWaiting > MOST_WAITING) return [`  Пачки небольшие, но перед вставкой в памяти уже ${mostWaiting} строк. Вставляйте, как только пачка набралась, а не когда файл прочитан.`];
      if (different < TOTAL) return [`  Дошло ${different} строк из ${TOTAL}. Куда делись последние?`];
      if (rows > different) return [`  Строк загружено ${rows}, а в файле их ${TOTAL}: часть вставлена дважды.`];
      return null;
    } catch (error) {
      return [`  Загрузка сорвалась: ${error.message.split("\n")[0]}`];
    }
  });
