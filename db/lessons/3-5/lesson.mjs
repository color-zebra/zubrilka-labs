import { queryClickHouse } from "../../cli/clickhouse.mjs";
import { runQuery, withDb, WORK_DB } from "../../cli/db.mjs";
import { forgottenTransactions, freeDates, request, sleep } from "../../cli/http.mjs";
import { withClickHouse, withRedis } from "../../cli/stores.mjs";
import { swap } from "../probes.mjs";

const readDb = (sql) => withDb(WORK_DB, async (db) => (await runQuery(db, sql))?.rows);
const LOGS = "Причина — в журнале: docker compose logs server";

/** Ждёт, пока условие выполнится, но не дольше limit. */
async function waitFor(ready, limit = 6000) {
  const until = Date.now() + limit;
  while (Date.now() < until) {
    if (await ready()) return true;
    await sleep(150);
  }
  return false;
}

/** Обработчик забирает строки сам, поэтому копию каждой пишет триггер: так видно, что положил сервер. */
async function watchOutbox(table, work) {
  await readDb(`
    DROP TABLE IF EXISTS lab_seen;
    CREATE TABLE lab_seen (id bigint, kind text, payload jsonb);
    CREATE OR REPLACE FUNCTION lab_copy_event() RETURNS trigger LANGUAGE plpgsql AS
      'BEGIN INSERT INTO lab_seen VALUES (NEW.id, NEW.kind, NEW.payload); RETURN NEW; END';
    CREATE OR REPLACE FUNCTION lab_refuse_event() RETURNS trigger LANGUAGE plpgsql AS
      'BEGIN RAISE EXCEPTION ''проверка: событие не записалось''; END';
    CREATE OR REPLACE TRIGGER lab_copy BEFORE INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION lab_copy_event();`);
  try {
    return await work({
      seen: async () => (await readDb("SELECT kind, payload FROM lab_seen")).map(([kind, payload]) => ({ kind, ...JSON.parse(payload) })),
      refuse: () => readDb(`CREATE OR REPLACE TRIGGER lab_refuse BEFORE INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION lab_refuse_event()`),
    });
  } finally {
    // Событие могло остаться и без брони: убираем всё, что записалось за время проверки.
    await readDb(`DELETE FROM ${table} WHERE id IN (SELECT id FROM lab_seen); DROP TRIGGER IF EXISTS lab_refuse ON ${table}; DROP TRIGGER IF EXISTS lab_copy ON ${table}; DROP TABLE lab_seen; DROP FUNCTION lab_copy_event, lab_refuse_event`);
  }
}

/** Пока идёт work, база принимает все команды транзакции, а на COMMIT отвечает ошибкой. */
async function withBrokenCommit(table, condition, work) {
  const clean = `DROP TRIGGER IF EXISTS lab_break ON ${table}; DROP FUNCTION IF EXISTS lab_break_commit`;
  await readDb(`${clean};
    CREATE FUNCTION lab_break_commit() RETURNS trigger LANGUAGE plpgsql AS
      'BEGIN RAISE EXCEPTION ''проверка: база не подтвердила транзакцию''; END';
    CREATE CONSTRAINT TRIGGER lab_break AFTER INSERT OR UPDATE ON ${table} DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW WHEN (${condition}) EXECUTE FUNCTION lab_break_commit()`);
  try {
    return await work();
  } finally {
    await readDb(clean);
  }
}

/** Пробные брони и всё, что о них успели записать, убираем: в сверке ученика их быть не должно. */
async function forgetBookings(last) {
  const mine = `(SELECT id FROM bookings WHERE id > ${last} AND apartment_id = 9 AND guest_id = 1)`;
  const others = (await readDb(`SELECT id FROM bookings WHERE id > ${last} AND id NOT IN ${mine}`)).flat();
  await readDb(`DELETE FROM outbox WHERE (payload ->> 'booking_id')::bigint IN ${mine};
    DELETE FROM payments WHERE booking_id IN ${mine}; DELETE FROM bookings WHERE id IN ${mine}`);
  // Событие о несостоявшейся брони обработчик тоже успел отправить: убираем всё новое, кроме чужих броней.
  await withClickHouse((client) => client.command({
    query: `ALTER TABLE booking_log DELETE WHERE booking_id > ${last} AND booking_id NOT IN (${[0, ...others].join(", ")}) SETTINGS mutations_sync = 2`,
  })).catch(() => null);
}

const probeEvents = async () => {
  const [[last]] = await readDb("SELECT max(id) FROM bookings");
  try {
    return await tryEvents();
  } finally {
    await forgetBookings(last);
  }
};

const tryEvents = () =>
  watchOutbox("outbox", async ({ seen, refuse }) => {
    const book = async (dates) => request("POST", "/bookings", { apartmentId: 9, guestId: 1, ...dates });
    const dates = await freeDates(9);
    const first = await book(dates);
    if (first.status !== 201) return [`Бронь на свободные даты получила ответ ${first.status}. ${LOGS}`];
    const [event, ...more] = await seen();
    if (!event) return ["Бронь есть, а события в outbox нет."];
    if (more.length) return ["На одну бронь в outbox легло несколько событий."];
    if (event.kind !== "booking" || event.booking_id !== first.body.id || event.apartment_id !== 9 || !event.amount) {
      return [`Событие о брони ${first.body.id} выглядит так: ${JSON.stringify(event)}. Нужен вид booking и вся бронь в payload.`];
    }
    if ((await book(dates)).status !== 409) return ["Вторая бронь на те же даты больше не получает отказ."];
    if ((await seen()).length > 1) return ["Бронь не прошла, даты заняты, а событие о ней осталось."];
    const cancel = () => request("POST", `/bookings/${first.body.id}/cancel`);
    if ((await cancel()).status !== 201) return ["Отмена брони больше не работает."];
    const cancels = (await seen()).filter(({ kind }) => kind === "cancel");
    const sameBooking = ({ booking_id, apartment_id, check_in, nights, amount }) => JSON.stringify([booking_id, apartment_id, check_in, nights, amount]);
    if (cancels.length !== 1 || cancels[0].booking_id !== first.body.id) return ["Бронь отменили, а события cancel о ней в outbox нет."];
    if (sameBooking(cancels[0]) !== sameBooking(event)) return [`В payload отмены нужна вся бронь, а там ${JSON.stringify(cancels[0])}.`];
    await cancel();
    if ((await seen()).length > 2) return ["Бронь уже отменена. Вторая отмена ничего не меняет, и события о ней быть не должно."];

    // Событие уже записано, а транзакция не состоялась: вместе с бронью и отменой должно исчезнуть и оно.
    const second = await book(dates);
    const before = (await seen()).length;
    await withBrokenCommit("bookings", "NEW.apartment_id = 9 AND NEW.guest_id = 1", async () => {
      await book(await freeDates(9));
      await request("POST", `/bookings/${second.body.id}/cancel`);
    });
    const ghosts = (await seen()).slice(before);
    if (ghosts.length > 0) {
      return [`База не подтвердила транзакцию: ${ghosts[0].kind === "cancel" ? "бронь не отменена" : "брони нет"}, а событие о ней в outbox осталось. Его записало другое соединение.`];
    }

    // Событие не записывается: ни брони, ни отмены тоже не должно быть.
    await refuse();
    const later = await freeDates(9);
    if ((await book(later)).status === 201) return ["Событие не записалось, а гость получил подтверждение."];
    const [[lost]] = await readDb(`SELECT count(*) FROM bookings WHERE apartment_id = 9 AND check_in = '${later.checkIn}' AND status <> 'cancelled'`);
    if (lost !== "0") return ["Событие не записалось, а бронь осталась: они не в одной транзакции."];
    await request("POST", `/bookings/${second.body.id}/cancel`);
    const [[status]] = await readDb(`SELECT status FROM bookings WHERE id = ${second.body.id}`);
    if (status === "cancelled") return ["Событие не записалось, а бронь отменена: они не в одной транзакции."];
    return (await forgottenTransactions()) > 0 ? ["После ошибки осталась открытая транзакция."] : [];
  });

const inserts = async (client) => Number((await queryClickHouse(client, "SELECT value FROM system.events WHERE event = 'InsertQuery'")).rows[0]?.[0] ?? 0);

/** Пробные события: номера броней больше настоящих, чтобы потом их убрать. */
const addEvents = (from, count) => `INSERT INTO outbox (kind, payload)
  SELECT 'booking', jsonb_build_object('booking_id', n, 'apartment_id', 9, 'check_in', '2029-12-01', 'nights', 2, 'amount', 5000)
  FROM generate_series(${from}::bigint, ${from + count - 1}) AS n`;

/**
 * Очередь, которая уже поработала: страниц много, а строк, по мнению базы, почти нет. При такой статистике подзапрос внутри
 * IN выполняется заново для каждой строки, и LIMIT 100 ничего не ограничивает. Всё — одной транзакцией: обработчик увидит
 * только пробные события, все сразу.
 */
const wearOut = `
  INSERT INTO outbox (kind, payload) SELECT 'cancel', jsonb_build_object('lab', repeat('x', 200)) FROM generate_series(1, 3000);
  DELETE FROM outbox WHERE payload ? 'lab' AND id < (SELECT max(id) FROM outbox WHERE payload ? 'lab');
  ANALYZE outbox;
  DELETE FROM outbox WHERE payload ? 'lab'`;

const probeWorker = () =>
  withClickHouse(async (client) => {
    const arrived = async (from, count) =>
      Number((await queryClickHouse(client, `SELECT uniqExact(booking_id) FROM booking_log WHERE booking_id >= ${from} AND booking_id < ${from + count}`)).rows[0][0]);
    const left = async () => Number((await readDb("SELECT count(*) FROM outbox"))[0][0]);
    const rename = (from, to) => client.command({ query: `RENAME TABLE ${from} TO ${to}` });
    let away = false;
    try {
      const before = await inserts(client);
      await readDb(`BEGIN; ${wearOut}; ${addEvents(4_000_000_001, 250)}; COMMIT`);
      if (!(await waitFor(async () => (await arrived(4_000_000_001, 250)) === 250))) {
        return [`В outbox положили 250 событий, за шесть секунд в ClickHouse дошло ${await arrived(4_000_000_001, 250)}. ${LOGS}`];
      }
      if (!(await waitFor(async () => (await left()) === 0, 2000))) return ["События дошли, а из outbox не удалились: через секунду они уйдут ещё раз."];
      const made = (await inserts(client)) - before;
      if (made > 20) return [`Ради 250 событий сделано вставок: ${made}. Отдавайте в send всю пачку сразу.`];
      if (made < 3) {
        return ["За один раз ушло больше ста событий. Накопятся миллионы — и такая пачка не поместится в память.",
          "Если LIMIT 100 на месте, база выполнила подзапрос заново для каждой строки: соберите номера один раз, через ANY(ARRAY(…))."];
      }

      await rename("booking_log", "booking_log_away");
      away = true;
      await readDb(addEvents(4_000_001_001, 5));
      await sleep(2500);
      if ((await left()) < 5) return ["ClickHouse не принял события, а из outbox они уже пропали."];
      // Одну строку держит сосед: остальные ждать его не должны.
      const sent = await withDb(WORK_DB, async (db) => {
        await db.query("BEGIN");
        await db.query("SELECT id FROM outbox ORDER BY id LIMIT 1 FOR UPDATE");
        await rename("booking_log_away", "booking_log");
        away = false;
        await waitFor(async () => (await arrived(4_000_001_001, 5)) >= 4, 5000);
        await sleep(300);
        const count = await arrived(4_000_001_001, 5);
        await db.query("ROLLBACK");
        return count;
      });
      if (sent < 4) return ["Одно событие заперто другим обработчиком, и все остальные ждут вместе с ним."];
      if (sent > 4) return ["Одно событие уже взял другой обработчик, а ваш отправил его тоже: оно уйдёт дважды. Строки надо запереть до отправки."];
      return (await waitFor(async () => (await arrived(4_000_001_001, 5)) === 5)) ? [] : ["ClickHouse снова отвечает, а отложенные события так и не дошли."];
    } finally {
      if (away) await rename("booking_log_away", "booking_log");
      await readDb("DELETE FROM outbox WHERE (payload ->> 'booking_id')::bigint > 4000000000");
      await readDb("VACUUM ANALYZE outbox");
      await client.command({ query: "ALTER TABLE booking_log DELETE WHERE booking_id > 4000000000 SETTINGS mutations_sync = 2" });
    }
  });

const card = (id) => `/apartments/${id}`;
const inCache = (id) => withRedis(async (client) => (await client.exists(`card:${id}`)) > 0);

const probeCards = () =>
  watchOutbox("card_outbox", async ({ seen, refuse }) => {
    const priceOf = async (id) => Number((await readDb(`SELECT price_per_night FROM apartments WHERE id = ${id}`))[0][0]);
    const prices = { 21: await priceOf(21), 22: await priceOf(22) };
    const wanted = prices[21] + 300;
    const patch = (id, value) => request("PATCH", card(id), { price: value });
    const allow = (rule) => withRedis((client) => client.sendCommand(["ACL", "SETUSER", "default", `${rule}del`, `${rule}unlink`]));
    try {
      await request("GET", card(21));
      if ((await patch(21, wanted)).status !== 200) return [`Хозяин меняет цену, а сервер не отвечает 200. ${LOGS}`];
      const events = await seen();
      if (events.length !== 1 || Number(events[0].apartment_id) !== 21) return [`После правки цены в card_outbox ждали одно событие с apartment_id 21, а там: ${JSON.stringify(events)}.`];
      if ((await request("GET", card(21))).body?.price_per_night !== wanted) return ["Хозяин поменял цену, а карточка показывает прежнюю."];
      if ((await patch(0, 100)).status !== 404) return ["Цену квартиры, которой нет, сервер больше не отклоняет с ответом 404."];

      // Redis временно не удаляет ключи: сервер не смог убрать карточки сразу, и это должен доделать обработчик.
      // Карточек две, и оба события достанутся ему одной пачкой.
      for (const id of [21, 22]) await request("GET", card(id));
      await allow("-");
      await patch(21, wanted + 300);
      await patch(22, prices[22] + 300);
      await sleep(1500);
      await allow("+");
      if (!(await waitFor(async () => !(await inCache(21)) && !(await inCache(22)), 5000))) {
        const [first, second] = [await inCache(21), await inCache(22)];
        return [first && second ? "Redis не смог удалить ключ сразу. Потом он ожил, а старая карточка всё ещё в кэше: событие потерялось."
          : `Цены поменяли у двух квартир, обработчик забрал оба события, а карточка ${first ? 21 : 22} осталась в кэше.`];
      }

      const count = (await seen()).length;
      await withBrokenCommit("apartments", "NEW.id = 21", () => patch(21, wanted + 600));
      if ((await seen()).length > count) return ["База не подтвердила транзакцию: цена прежняя, а событие о ней в card_outbox осталось. Его записало другое соединение."];

      await refuse();
      await patch(21, wanted + 900);
      return (await priceOf(21)) === wanted + 900 ? ["Событие не записалось, а цена изменилась: они не в одной транзакции."] : [];
    } finally {
      await allow("+");
      for (const id of [21, 22]) await readDb(`UPDATE apartments SET price_per_night = ${prices[id]} WHERE id = ${id}`);
      await withRedis((client) => client.del(["card:21", "card:22"]));
    }
  });

const EVENT = (id, kind, booking, apartment, amount) => `INSERT INTO booking_log (event_id, kind, booking_id, apartment_id, check_in, nights, amount)
  VALUES (${id}, '${kind}', ${booking}, ${apartment}, '2029-12-01', 2, ${amount});`;
const OUTBOX = (kind) => `INSERT INTO outbox (kind, payload) VALUES ('${kind}', '{"booking_id": 1}')`;
const LOG = (engine, key) => `CREATE OR REPLACE TABLE booking_log (event_id UInt64, kind LowCardinality(String), booking_id UInt32,
  apartment_id UInt32, check_in Date, nights UInt16, amount UInt32) ENGINE = ${engine} ORDER BY ${key}`;
const TWO = [EVENT(1, "booking", 101, 9, 10_400), EVENT(2, "booking", 102, 9, 5_200), EVENT(3, "booking", 103, 20, 9_500)].join("\n");

export default {
  title: "Всё вместе и не разъехалось",
  tasks: [
    {
      kind: "clickhouse",
      text: `
        Таблица booking_log для броней и отмен. Создайте её заново с теми же столбцами и ещё одним: event_id типа UInt64,
        номер события. Событие с тем же номером может прийти дважды, и тогда таблица должна оставить одно.`,
      facts: [
        `SELECT concat('В booking_log нет столбца ', name, ' типа ', type, '.') FROM (
           SELECT arrayJoin([('event_id', 'UInt64'), ('kind', 'LowCardinality(String)'), ('booking_id', 'UInt32'), ('apartment_id', 'UInt32'),
             ('check_in', 'Date'), ('nights', 'UInt16'), ('amount', 'UInt32')]) AS c, c.1 AS name, c.2 AS type)
         WHERE (name, type) NOT IN (SELECT name, type FROM system.columns WHERE database = currentDatabase() AND table = 'booking_log')`,
        `SELECT concat('Вид таблицы — ', engine, ': повторы он не убирает.') FROM system.tables
         WHERE database = currentDatabase() AND name = 'booking_log' AND engine <> 'ReplacingMergeTree'`,
      ],
      copy: { booking_log: "0" },
      trials: [
        {
          sql: `${EVENT(1, "booking", 101, 9, 10_400)}\n${EVENT(2, "cancel", 101, 9, 10_400)}\n${EVENT(3, "booking", 102, 20, 10_400)}`,
          fact: `SELECT concat('Бронь, её отмена и другая бронь — три разных события, а таблица оставила ', toString(n), '.')
                 FROM (SELECT count() AS n FROM booking_log FINAL) WHERE n < 3`,
        },
        {
          sql: `${EVENT(1, "booking", 101, 9, 10_400)}\n${EVENT(1, "booking", 101, 9, 10_400)}`,
          fact: "SELECT 'Одно и то же событие пришло дважды, и таблица оставила обе строки.' WHERE (SELECT count() FROM booking_log FINAL) > 1",
        },
      ],
      spoiled: [
        { sql: LOG("ReplacingMergeTree", "booking_id"), undo: LOG("ReplacingMergeTree", "event_id") },
        { sql: LOG("ReplacingMergeTree", "(kind, check_in)"), undo: LOG("ReplacingMergeTree", "event_id") },
        { sql: LOG("MergeTree", "event_id"), undo: LOG("ReplacingMergeTree", "event_id") },
      ],
      fine: [
        {
          sql: `CREATE OR REPLACE TABLE booking_log (event_id UInt64, kind LowCardinality(String), booking_id UInt32,
            apartment_id UInt32, check_in Date, nights UInt16, amount UInt32) ENGINE = ReplacingMergeTree ORDER BY (booking_id, event_id)`,
          undo: `CREATE OR REPLACE TABLE booking_log (event_id UInt64, kind LowCardinality(String), booking_id UInt32,
            apartment_id UInt32, check_in Date, nights UInt16, amount UInt32) ENGINE = ReplacingMergeTree ORDER BY event_id`,
        },
        {
          sql: `CREATE OR REPLACE TABLE booking_log (event_id UInt64, kind LowCardinality(String), booking_id UInt32,
            apartment_id UInt32, check_in Date, nights UInt16, amount UInt32) ENGINE = ReplacingMergeTree ORDER BY (kind, booking_id)`,
          undo: `CREATE OR REPLACE TABLE booking_log (event_id UInt64, kind LowCardinality(String), booking_id UInt32,
            apartment_id UInt32, check_in Date, nights UInt16, amount UInt32) ENGINE = ReplacingMergeTree ORDER BY event_id`,
        },
      ],
    },
    {
      kind: "state",
      text: `
        Это задание для Postgres. Создайте таблицу исходящих событий outbox: id — номер, который база ставит сама,
        kind — вид события, только booking или cancel, payload — подробности в jsonb, created_at — когда записано,
        ставится само. Пустым не бывает ни один столбец.`,
      facts: [
        `SELECT 'Таблицы outbox нет.' WHERE to_regclass('outbox') IS NULL`,
        `SELECT 'В outbox нет столбца ' || v.name || ' типа ' || v.type || '.'
         FROM (VALUES ('id', 'bigint'), ('kind', 'text'), ('payload', 'jsonb'), ('created_at', 'timestamp with time zone')) AS v (name, type)
         WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns AS c WHERE c.table_name = 'outbox' AND c.column_name = v.name AND c.data_type = v.type)`,
        `SELECT 'Столбец ' || column_name || ' в outbox разрешает NULL.' FROM information_schema.columns
         WHERE table_name = 'outbox' AND is_nullable = 'YES'`,
        `SELECT 'Время в outbox должно ставиться само.' FROM information_schema.columns
         WHERE table_name = 'outbox' AND column_name = 'created_at' AND column_default IS NULL`,
      ],
      rules: [
        { what: "вставить событие, не называя номер и время", sql: OUTBOX("booking") },
        { what: "вставить отмену", sql: OUTBOX("cancel") },
        { what: "событие вида canceled, с опечаткой", error: "23514", sql: OUTBOX("canceled") },
      ],
      fine: [
        {
          sql: `DROP TABLE outbox; CREATE TABLE outbox (id bigserial PRIMARY KEY, kind text NOT NULL CHECK (kind IN ('booking', 'cancel')),
            payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
          undo: `DROP TABLE outbox; CREATE TABLE outbox (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, kind text NOT NULL CHECK (kind IN ('booking', 'cancel')),
            payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
        },
      ],
      spoiled: [
        {
          sql: `DROP TABLE outbox; CREATE TABLE outbox (id bigserial PRIMARY KEY, kind text NOT NULL CHECK (kind IN ('booking', 'cancel')),
            payload jsonb NOT NULL, created_at timestamptz DEFAULT now())`,
          undo: `DROP TABLE outbox; CREATE TABLE outbox (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, kind text NOT NULL CHECK (kind IN ('booking', 'cancel')),
            payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
        },
      ],
    },
    {
      kind: "server",
      file: "bookings.ts",
      needs: 2,
      probe: probeEvents,
      wrong: [
        `@Post()
async create(@Body() body: NewBooking) {
  const booking = await insertBooking(pool, body);
  await pool.query("INSERT INTO outbox (kind, payload) VALUES ('booking', $1)", [booking]);
  return { id: booking.booking_id, status: 'new' };
}`,
        // Событие уходит через другое соединение, мимо транзакции.
        swap(["await client.query(\n    `INSERT INTO outbox", "await pool.query(\n    `INSERT INTO outbox"]),
      ],
    },
    {
      kind: "server",
      file: "outbox.ts",
      needs: 2,
      probe: probeWorker,
      wrong: [
        `async function drain(table: string, send: Send) {
  const { rows } = await transaction((client) => client.query(
    \`DELETE FROM \${table} WHERE id = ANY(ARRAY(SELECT id FROM \${table} ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED)) RETURNING id, kind, payload\`,
  ));
  if (rows.length > 0) await send(rows);
  return rows.length;
}`,
        `async function drain(table: string, send: Send) {
  return transaction(async (client) => {
    const { rows } = await client.query(\`DELETE FROM \${table} WHERE id = ANY(ARRAY(SELECT id FROM \${table} ORDER BY id LIMIT 100 FOR UPDATE)) RETURNING id, kind, payload\`);
    if (rows.length > 0) await send(rows);
    return rows.length;
  });
}`,
        `async function drain(table: string, send: Send) {
  return transaction(async (client) => {
    const { rows } = await client.query(\`DELETE FROM \${table} WHERE id = ANY(ARRAY(SELECT id FROM \${table} ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED)) RETURNING id, kind, payload\`);
    for (const row of rows) await send([row]);
    return rows.length;
  });
}`,
        `async function drain(table: string, send: Send) {
  return transaction(async (client) => {
    const { rows } = await client.query(\`DELETE FROM \${table} WHERE id = ANY(ARRAY(SELECT id FROM \${table} ORDER BY id LIMIT 5000 FOR UPDATE SKIP LOCKED)) RETURNING id, kind, payload\`);
    if (rows.length > 0) await send(rows);
    return rows.length;
  });
}`,
        // База вправе выполнить подзапрос заново для каждой строки: предела в сто строк нет.
        swap(["id = ANY(ARRAY(", "id IN (("]),
        // Строки не заперты: второй обработчик отправит их ещё раз.
        `async function drain(table: string, send: Send) {
  return transaction(async (client) => {
    const { rows } = await client.query(\`SELECT id, kind, payload FROM \${table} ORDER BY id LIMIT 100\`);
    if (rows.length > 0) await send(rows);
    await client.query(\`DELETE FROM \${table} WHERE id = ANY($1)\`, [rows.map(({ id }) => id)]);
    return rows.length;
  });
}`,
      ],
      right: [
        `async function drain(table: string, send: Send) {
  return transaction(async (client) => {
    const { rows } = await client.query(\`SELECT id, kind, payload FROM \${table} ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED\`);
    if (rows.length > 0) await send(rows);
    await client.query(\`DELETE FROM \${table} WHERE id = ANY($1)\`, [rows.map(({ id }) => id)]);
    return rows.length;
  });
}`,
      ],
    },
    {
      kind: "clickhouse",
      needs: 1,
      text: `
        Отчёт по booking_log: для каждой квартиры — сколько броней осталось после отмен и на какую сумму.
        Столбцы: квартира, брони, сумма. Событие, которое пришло дважды, считается один раз.`,
      copy: { booking_log: "0" },
      variants: [
        { what: "бронь отменили", sql: `${TWO}\n${EVENT(4, "cancel", 101, 9, 10_400)}` },
        { what: "событие о брони пришло дважды", sql: `SYSTEM STOP MERGES booking_log;\n${TWO}\n${EVENT(1, "booking", 101, 9, 10_400)}` },
        { what: "дважды пришла отмена", sql: `SYSTEM STOP MERGES booking_log;\n${TWO}\n${EVENT(4, "cancel", 101, 9, 10_400)}\n${EVENT(4, "cancel", 101, 9, 10_400)}` },
      ],
      right: [
        `SELECT apartment_id, uniqExactIf(event_id, kind = 'booking') - uniqExactIf(event_id, kind = 'cancel') AS b, sum(if(kind = 'booking', amount, -toInt64(amount)))
         FROM (SELECT DISTINCT * FROM booking_log) GROUP BY apartment_id`,
        swap(["FROM booking_log FINAL", "FROM (SELECT * FROM booking_log LIMIT 1 BY event_id)"]),
      ],
      wrong: [
        `SELECT apartment_id, countIf(kind = 'booking') - countIf(kind = 'cancel'), sumIf(amount, kind = 'booking') - sumIf(amount, kind = 'cancel') FROM booking_log GROUP BY apartment_id`,
        `SELECT apartment_id, countIf(kind = 'booking'), sumIf(amount, kind = 'booking') FROM booking_log FINAL GROUP BY apartment_id`,
      ],
    },
    {
      kind: "server",
      file: "outbox.ts",
      needs: 4,
      probe: probeCards,
      wrong: [
        `async function dropCards(events: OutboxEvent[]) {
  await redis.del(events.map(({ payload }) => \`card:\${payload.apartment_id}\`)).catch(() => null);
}`,
        // Из пачки убрана одна карточка.
        swap(["await redis.del(keys)", "await redis.del(keys[0])"]),
        // Событие уходит мимо транзакции.
        swap(["await client.query(\n      `INSERT INTO card_outbox", "await pool.query(\n      `INSERT INTO card_outbox"]),
      ],
      right: [
        swap(["    return rows[0];\n  });\n  await quickly(redis.del(`card:${id}`));\n", "    await quickly(redis.del(`card:${id}`));\n    return rows[0];\n  });\n"]),
      ],
    },
  ],
};
