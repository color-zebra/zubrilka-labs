// Запросы к серверу «Ключа» и пробы его поведения: ими пользуются и задания, и самопроверка.
import { readdirSync, statSync } from "node:fs";
import { withDb, WORK_DB } from "./db.mjs";

export const SERVER = WORK_DB === "klyuch" ? process.env.SERVER_URL : "http://server-selftest:3000";
export const NO_SERVER = "Сервер не отвечает. Поднимите его: docker compose --profile server up -d. Журнал: docker compose logs server";

export const POOL_IS_DEAD =
  "Сервер жив, но на запросы к базе не отвечает: свободных соединений в пуле не осталось. " +
  "Перезапустите его: docker compose restart server";

/** Ответ сервера; status 0 — ответа не было за отведённое время. */
export async function request(method, path, body, timeout = 5000) {
  try {
    const response = await fetch(SERVER + path, {
      method,
      headers: body ? { "content-type": "application/json" } : {},
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
    const text = await response.text();
    return { status: response.status, body: text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : text };
  } catch {
    return { status: 0, body: null };
  }
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Что мешает серверу отвечать; null — всё в порядке. О своей поломке рассказывает он сам: server/watch.mjs. */
export async function serverTrouble() {
  const { status, body } = await request("GET", "/pool", null, 2000);
  if (status === 200) return null;
  return body?.broken ? `Сервер не работает. ${body.broken}` : NO_SERVER;
}

/** Ждёт, пока сервер перезапустится с новым кодом. */
export async function waitForRestart(since, limit = 40_000) {
  const started = Date.now();
  while (Date.now() < started + limit) {
    const { status, body } = await request("GET", "/pool", null, 1000);
    if (status === 200 && body.uptime * 1000 < Date.now() - since) return true;
    // Новый код не запустился: ждать больше нечего. Первые секунды это ещё может быть ответ о прошлом коде.
    if (body?.broken && Date.now() - started > 3000) return false;
    await sleep(250);
  }
  return false;
}

/** Ученик мог сохранить код секунду назад: даём серверу перезапуститься. Не перезапустился — проверяем тот, что есть. */
export async function waitForSavedCode() {
  const src = `${WORK_DB === "klyuch" ? "/lab/workspace" : "/selftest"}/server/src`;
  const saved = Math.max(...readdirSync(src).map((name) => statSync(`${src}/${name}`).mtimeMs));
  if (Date.now() - saved < 20_000) await waitForRestart(saved, 12_000);
}

export async function isPoolDead() {
  return (await request("GET", "/apartments/20/bookings", null, 3000)).status === 0;
}

/** Сколько запросов в базу и сколько прочитанных страниц стоил один запрос к серверу. */
export const countQueries = (method, path) => countQueriesOf(() => request(method, path, null, 30_000));

/** То же для любой работы: например, для сорока посетителей разом. */
export async function countQueriesOf(work) {
  return withDb(WORK_DB, async (db) => {
    const mine = "dbid = (SELECT oid FROM pg_database WHERE datname = current_database()) AND query NOT LIKE '%pg_stat_statements%'";
    // Разница до и после, а не обнуление: счётчики ещё нужны ученику.
    const measure = async () =>
      (await db.query(`SELECT COALESCE(sum(calls), 0) AS calls, COALESCE(sum(shared_blks_hit + shared_blks_read), 0) AS pages FROM pg_stat_statements WHERE ${mine}`)).rows[0];
    const before = await measure();
    const response = await work();
    const after = await measure();
    return { response, queries: after.calls - before.calls, pages: after.pages - before.pages };
  });
}

/** Свободные даты квартиры: каждый раз новые, далеко в будущем. */
export async function freeDates(apartmentId) {
  return withDb(WORK_DB, async (db) => {
    const { rows } = await db.query(
      `SELECT GREATEST(max(check_out), '2029-12-01') + 1 AS check_in, GREATEST(max(check_out), '2029-12-01') + 4 AS check_out
       FROM bookings WHERE apartment_id = $1`,
      [apartmentId],
    );
    return { checkIn: rows[0].check_in, checkOut: rows[0].check_out };
  });
}

/** Прошлая гонка могла оставить вставки, которые ещё ждут друг друга. Пока они не кончились, свободные даты не выбрать. */
async function waitForOldInserts() {
  await withDb(WORK_DB, async (db) => {
    for (let i = 0; i < 60; i++) {
      const { rows } = await db.query(
        `SELECT 1 FROM pg_stat_activity
         WHERE datname = current_database() AND pid <> pg_backend_pid() AND state = 'active' AND query ILIKE '%INSERT INTO bookings%'`,
      );
      if (rows.length === 0) return;
      await sleep(500);
    }
  });
}

/** Двадцать гостей бронируют одни даты разом. Возвращает, сколько ответов какого вида пришло. */
export async function raceForBooking(apartmentId = 9, guests = 20) {
  await waitForOldInserts();
  const dates = await freeDates(apartmentId);
  // Прогреваем: соединения с базой должны быть открыты до старта, иначе запросы придут по очереди.
  await Promise.all(Array.from({ length: guests }, () => request("GET", `/apartments/${apartmentId}/bookings`)));
  const started = Date.now();
  const answers = await Promise.all(
    Array.from({ length: guests }, (_, i) => request("POST", "/bookings", { apartmentId, guestId: 1 + (i % 8), ...dates })),
  );
  return { dates, answers: countBy(answers.map(({ status }) => status)), wait: Date.now() - started };
}

export function countBy(values) {
  const counts = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}

/** Сколько соединений сейчас одолжено и не возвращено. */
export async function borrowedConnections() {
  await sleep(100);
  const { body } = await request("GET", "/pool");
  return body.total - body.idle;
}

/** После дюжины отмен с ошибкой соседний адрес обязан отвечать. */
export async function survivesFailedCancels() {
  for (let i = 0; i < 12; i++) await request("POST", "/bookings/8/cancel", null, 500);
  return (await request("GET", "/apartments/20/bookings", null, 3000)).status === 200;
}

export async function forgottenTransactions() {
  return withDb(WORK_DB, async (db) => {
    const { rows } = await db.query(
      "SELECT count(*) AS n FROM pg_stat_activity WHERE datname = current_database() AND state = 'idle in transaction'",
    );
    return Number(rows[0].n);
  });
}

const UNION = "нет такой%' UNION SELECT id, email, 0 FROM guests -- ";
/** Одной атаки мало: код, который убирает первый апостроф, слово UNION или два дефиса, её отобьёт, а соседнюю пропустит. */
const ATTACKS = [UNION, `'${UNION}`, `''${UNION}`, `${"'".repeat(3)}${UNION}`, "нет такой%' union select id, email, 0 from guests where '%' = '"];

export async function leaksEmails() {
  for (const attack of ATTACKS) {
    const { body } = await request("GET", `/apartments?title=${encodeURIComponent(attack)}`);
    if (JSON.stringify(body).includes("@example.com")) return true;
  }
  return false;
}
