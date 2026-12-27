// Гонка для заданий-запросов: сосед уже поменял нужную строку, но ещё не подтвердил, и команда ученика его ждёт.
// Обычная проверка идёт в одной транзакции и такую ошибку не увидит. Чтобы не трогать данные ученика, таблицы копируются
// в схему lab_race: команда находит в ней копии, а остальные таблицы — на прежнем месте.
import { explainDifference } from "./compare.mjs";
import { connect, runQuery, withDb, WORK_DB } from "./db.mjs";

const SCHEMA = "lab_race";
const IN_COPY = { options: `-c search_path=${SCHEMA},public` };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function copyTables({ tables, given }) {
  await withDb(WORK_DB, async (db) => {
    await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA}`);
    for (const table of tables) {
      await db.query(`CREATE TABLE ${SCHEMA}.${table} (LIKE public.${table} INCLUDING ALL); INSERT INTO ${SCHEMA}.${table} SELECT * FROM public.${table}`);
    }
    await db.query(given);
  }, IN_COPY);
}

/** Ждёт, пока команда упрётся в чужую запертую строку. Не упёрлась и закончилась — тоже ответ. */
async function waitUntilBlocked(db, pid, isDone) {
  for (let i = 0; i < 100 && !isDone(); i++) {
    const { rows } = await db.query("SELECT cardinality(pg_blocking_pids($1)) > 0 AS blocked", [pid]);
    if (rows[0].blocked === "t") return;
    await sleep(50);
  }
}

/** Что осталось в базе, если сосед успел первым. */
async function runBesideNeighbor(race, command) {
  await copyTables(race);
  const neighbor = await connect(WORK_DB, IN_COPY);
  const guest = await connect(WORK_DB, IN_COPY);
  try {
    const { rows } = await guest.query("SELECT pg_backend_pid() AS pid");
    await neighbor.query("BEGIN");
    await neighbor.query(race.neighbor);
    let done = false;
    let error = null;
    const work = guest.query(command)
      .catch((caught) => { error = caught; })
      .finally(() => { done = true; });
    await waitUntilBlocked(neighbor, rows[0].pid, () => done);
    await neighbor.query("COMMIT");
    await work;
    return { error, seen: await runQuery(neighbor, race.probe) };
  } finally {
    await guest.end();
    await neighbor.end();
  }
}

/** null — команда выдержала гонку, иначе строки с объяснением. */
export async function checkRace(race, solution, answer) {
  try {
    const expected = await runBesideNeighbor(race, solution);
    const mine = await runBesideNeighbor(race, answer);
    if (mine.error && !expected.error) return [`  Если ${race.what}, команда падает: ${mine.error.message}`];
    const difference = explainDifference(mine.seen, expected.seen);
    return difference && [`  Команда сработала, но если ${race.what}, в базе останется не то.`, ...difference];
  } finally {
    await withDb(WORK_DB, (db) => db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`));
  }
}
