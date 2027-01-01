// Общее для проверок третьего практикума: возвраты, задания, исполнители и книга банка.
import { connect, query } from "./db.mjs";
import { rub, whileFailing } from "./design.mjs";
import { get, keeper, neighbors, post } from "./http.mjs";
import { until } from "./measure.mjs";

export { rub, whileFailing };
export const ok = ({ status }) => status === 200 || status === 201;
/** Ответ сервера словами: «500» или «нет ответа за 5 с». */
export const answer = ({ status, body, error }) => (status ? `${status}${body?.title || body?.message ? ` «${body.title ?? body.message}»` : ""}` : `«нет ответа: ${error}»`);

export const setBank = (settings) => neighbors("ledger", settings);
/** Книга банка: calls — кто звонил, entries — какие деньги ушли на самом деле. */
export const ledger = () => neighbors("ledger");
/** Ждёт, пока в банк позвонят столько раз. false — не дождались. */
export const calls = (count, ms = 5000) => until(async () => (await ledger()).calls.length >= count, ms, 30);
/** Ждёт, пока кто-нибудь висит на звонке. */
export const onCall = (count = 1, ms = 5000) => until(async () => (await ledger()).open >= count, ms, 30);

export const checkout = (id, withhold, options) => post(`/bookings/${id}/checkout`, withhold === undefined ? {} : { withhold }, options);
export const depositPage = async (id) => (await get(`/bookings/${id}/deposit`)).body;
export const booking = async (id) => (await query("SELECT * FROM bookings WHERE id = $1", [id]))[0];
export const refundsOf = (id) => query("SELECT * FROM refunds WHERE booking_id = $1 ORDER BY id", [id]);
export const jobs = () => query("SELECT * FROM jobs ORDER BY id");

/** Возврат прямо в базе, мимо сервера: квартиру приняли, задание записано. Так задание проверяется само, без прошлых. */
export async function putRefund(id, withheld = 0, run = query, tries = 0) {
  const [row] = await run(
    `WITH b AS (UPDATE bookings SET checked_out_at = now(), withheld = $2 WHERE id = $1 RETURNING id, deposit, payment),
          r AS (INSERT INTO refunds (booking_id, amount) SELECT id, deposit - $2 FROM b RETURNING id, amount),
          j AS (INSERT INTO jobs (kind, payload, tries) SELECT 'refund', jsonb_build_object('refundId', id), $3 FROM r RETURNING id)
     SELECT b.payment, r.id AS "refundId", r.amount, j.id AS "jobId" FROM b, r, j`,
    [id, withheld, tries],
  );
  return { booking: id, ...row };
}

/** Ждёт, пока сделают все задания. false — не дождались. */
export const allDone = (ms = 6000) => until(async () => (await jobs()).every(({ state }) => state === "done"), ms);

/** Что ушло гостям и что должно было уйти. Первое расхождение — словами, иначе null. */
export async function moneyProblem(refunds) {
  const { entries } = await ledger();
  for (const { booking: id, payment, amount } of refunds) {
    const mine = entries.filter((entry) => entry.payment === payment);
    const sum = mine.reduce((total, entry) => total + entry.amount, 0);
    if (mine.length === 0) return `  Бронь ${id}: гостю надо вернуть ${rub(amount)}, а банк денег не отдавал.`;
    if (mine.length > 1) return `  Бронь ${id}: гостю надо вернуть ${rub(amount)}, а банк отдал деньги ${mine.length} раза, всего ${rub(sum)}.`;
    if (sum !== amount) return `  Бронь ${id}: гостю надо вернуть ${rub(amount)}, а банк отдал ${rub(sum)}.`;
  }
  return null;
}

export const setWorkers = async (count) => {
  await keeper(`POST /workers?count=${count}`);
  return until(async () => (await keeper("GET /workers")).filter(({ state }) => state === "running").length === count, 15_000);
};
export const worker = (what, n) => keeper(`POST /workers/${what}?n=${n}`);

/** Соединения исполнителей с базой, у которых открыта транзакция. */
export const openTransactions = async () =>
  (await query("SELECT count(*)::integer AS n FROM pg_stat_activity WHERE datname = current_database() AND application_name = 'worker' AND xact_start IS NOT NULL"))[0].n;

export const waitingForLock = async (who = "worker") =>
  (await query("SELECT count(*)::integer AS n FROM pg_stat_activity WHERE datname = current_database() AND application_name = $1 AND wait_event_type = 'Lock'", [who]))[0].n;

/**
 * Таблица, которая пожила: через неё прошли тысячи заданий, их убрали, и статистика помнит её пустой. На такой база
 * выполняет запросы другим способом, и запрос, верный на новой таблице, берёт лишнее.
 */
export async function ageJobs() {
  await query("ALTER TABLE jobs SET (autovacuum_enabled = false)");
  await query("INSERT INTO jobs (kind, payload, state) SELECT 'refund', '{\"refundId\": 0}', 'done' FROM generate_series(1, 2000)");
  await query("DELETE FROM jobs");
  await query("ANALYZE jobs");
}

/** Возвраты, которые исполнители увидят в один миг: таблица заперта, пока каждый не упрётся в замок. */
export async function burst(ids, workers) {
  const db = await connect();
  try {
    await db.query("BEGIN");
    await db.query("LOCK TABLE jobs IN ACCESS EXCLUSIVE MODE");
    await until(async () => (await waitingForLock()) >= workers, 5000, 20);
    const refunds = [];
    for (const id of ids) refunds.push(await putRefund(id, 0, async (sql, values) => (await db.query(sql, values)).rows));
    await db.query("COMMIT");
    return refunds;
  } finally {
    await db.end();
  }
}

/**
 * Пока исполнитель собирается отметить задание, его берёт другой: work заставляет первого писать, строка в это время заперта,
 * а в ней уже новый номер взятия.
 */
export async function takeAway(jobId, work) {
  const db = await connect();
  try {
    await db.query("BEGIN");
    await db.query("UPDATE jobs SET take_no = take_no + 1, taken_until = clock_timestamp() + interval '1 minute' WHERE id = $1", [jobId]);
    await work();
    await until(async () => (await waitingForLock()) > 0, 1500, 20);
    // Дать подойти к замку и самой записи, а не только продлению.
    await new Promise((resolve) => setTimeout(resolve, 150));
    await db.query("COMMIT");
  } finally {
    await db.end();
  }
}

/** Событие банка от имени самого банка. */
export const sendEvent = (event) => post("/bank/events", event, { timeout: 8000 });
export const event = (id, refundId, version, type, amount) => ({ id, refundId, version, type, amount });
/** Сколько гость получил по этому возврату, если верить записям «Ключа». */
export const received = async (refundId) => (await query("SELECT -coalesce(sum(amount), 0)::integer AS sum FROM money WHERE refund_id = $1", [refundId]))[0].sum;

/** Несколько просьб к серверу в один миг: lock запирает таблицу или строку, просьбы по очереди упираются в замок, и он открывается. */
export async function atOnce(lock, asks) {
  const db = await connect();
  try {
    await db.query("BEGIN");
    await db.query(lock);
    const answers = [];
    for (const [i, send] of asks.entries()) {
      answers.push(send());
      await until(async () => (await waitingForLock("server")) > i, 1500, 20);
    }
    await db.query("COMMIT");
    return await Promise.all(answers);
  } finally {
    await db.end();
  }
}

/** Письма прямо в базе, мимо сервера. Возвращает номера заданий. */
export const putMail = async (numbers) =>
  (await query("INSERT INTO jobs (kind, payload) SELECT 'mail', jsonb_build_object('to', 'guest' || n || '@example.com', 'text', 'Залог возвращаем') FROM unnest($1::integer[]) AS n RETURNING id", [numbers])).map(({ id }) => id);

/**
 * Записывает каждую неудачу и паузу, которую после неё назначили. Следит сама база, поэтому точно и для любого решения.
 * Возвращает функцию: tries, pause — секунд, until — до какого времени ждать, next — когда взяли снова.
 */
export async function watchPauses() {
  await query(`
    CREATE TABLE lab_pauses (job bigint, tries integer, pause float8, until float8);
    CREATE TABLE lab_takes (job bigint, at float8);
    CREATE FUNCTION lab_watch() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.tries > OLD.tries THEN
        INSERT INTO lab_pauses VALUES (NEW.id, NEW.tries, extract(epoch FROM NEW.not_before - clock_timestamp()), extract(epoch FROM NEW.not_before));
      ELSIF NEW.take_no > OLD.take_no THEN
        INSERT INTO lab_takes VALUES (NEW.id, extract(epoch FROM clock_timestamp()));
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER lab_watch AFTER UPDATE ON jobs FOR EACH ROW EXECUTE FUNCTION lab_watch();`);
  return () => query(`
    SELECT job, tries, pause, until,
           (SELECT min(at) FROM lab_takes AS t WHERE t.job = p.job AND t.at > p.until - p.pause) AS next
    FROM lab_pauses AS p`);
}
