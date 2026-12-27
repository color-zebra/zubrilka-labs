import { swap } from "../probes.mjs";

const EVENTS = { events: "visitor % 50 = 0" };
const HOURLY = { hourly_metrics: "1" };

const BLANK = `export async function load(client, rows) {
  for await (const row of rows) {
    await client.insert({
      table: 'old_events',
      values: [row],
      format: 'JSONEachRow',
    });
  }
}
`;

export default {
  title: "Аналитика в ClickHouse",
  tasks: [
    {
      kind: "clickhouse",
      text: `
        Хозяин хочет видеть статистику своей квартиры, а таблица events ради одной квартиры читается вся.
        Создайте таблицу apartment_events со столбцами at, kind, visitor, apartment_id, source (типы — как в events)
        и таким ключом сортировки, чтобы события одной квартиры лежали рядом.
        Перенесите в неё все события, у которых есть квартира: apartment_id больше нуля.`,
      facts: [
        `SELECT 'Таблицы apartment_events нет.' WHERE NOT EXISTS (SELECT 1 FROM system.tables WHERE database = currentDatabase() AND name = 'apartment_events')`,
        `SELECT concat('В apartment_events нет столбца ', name, ' типа ', type, '.') FROM system.columns
         WHERE database = currentDatabase() AND table = 'events' AND name IN ('at', 'kind', 'visitor', 'apartment_id', 'source')
           AND (name, type) NOT IN (SELECT name, type FROM system.columns WHERE database = currentDatabase() AND table = 'apartment_events')`,
        `SELECT concat('В apartment_events строк: ', toString(mine), ', а событий с квартирой: ', toString(expected), '.')
         FROM (SELECT (SELECT count() FROM apartment_events) AS mine, (SELECT count() FROM events WHERE apartment_id > 0) AS expected)
         WHERE mine <> expected`,
        `SELECT 'Число строк верное, но сами события отличаются от events.'
         WHERE (SELECT sum(sipHash64(at, kind, visitor, apartment_id, source)) FROM apartment_events)
            <> (SELECT sum(sipHash64(at, kind, visitor, apartment_id, source)) FROM events WHERE apartment_id > 0)`,
      ],
      reads: [
        { what: "просмотры квартиры 9 по дням", sql: "SELECT toDate(at) AS day, count() FROM apartment_events WHERE apartment_id = 9 AND kind = 'view' GROUP BY day", read: 150_000 },
        { what: "откуда приходят смотреть квартиру 20", sql: "SELECT source, uniqExact(visitor) FROM apartment_events WHERE apartment_id = 20 GROUP BY source", read: 150_000 },
      ],
      spoiled: [
        {
          sql: `CREATE OR REPLACE TABLE apartment_events ENGINE = MergeTree ORDER BY (kind, at) AS
                SELECT at, kind, visitor, apartment_id, source FROM events WHERE apartment_id > 0`,
          undo: `CREATE OR REPLACE TABLE apartment_events ENGINE = MergeTree ORDER BY (apartment_id, kind, at) AS
                 SELECT at, kind, visitor, apartment_id, source FROM events WHERE apartment_id > 0`,
        },
      ],
      fine: [
        {
          sql: `CREATE OR REPLACE TABLE apartment_events ENGINE = MergeTree ORDER BY (kind, apartment_id, at) AS
                 SELECT at, kind, visitor, apartment_id, source FROM events WHERE apartment_id > 0`,
          undo: `CREATE OR REPLACE TABLE apartment_events ENGINE = MergeTree ORDER BY (apartment_id, kind, at) AS
                 SELECT at, kind, visitor, apartment_id, source FROM events WHERE apartment_id > 0`,
        },
      ],
    },
    {
      kind: "clickhouse",
      text: `
        Воронка рекламы за август по городам: сколько разных людей смотрели квартиры, сколько открыли форму брони
        и сколько забронировали. Столбцы: город, посмотрели, открыли форму, забронировали.
        Считаем события, у которых источник — «реклама». Числа нужны точные.`,
      copy: EVENTS,
      variants: [
        {
          what: "человек посмотрел квартиру в последнюю секунду августа, а другой — в первую секунду сентября",
          sql: `INSERT INTO events VALUES ('2029-08-31 23:59:59', 'view', 1, 9, 'Казань', 'реклама', 'телефон', 0);
                INSERT INTO events VALUES ('2029-09-01 00:00:00', 'view', 2, 9, 'Казань', 'реклама', 'телефон', 0);`,
        },
        {
          what: "рекламу увидят ещё двести тысяч человек",
          sql: "INSERT INTO events SELECT '2029-08-10 12:00:00', 'view', 100000000 + number, 9, 'Казань', 'реклама', 'телефон', 0 FROM numbers(200000);",
        },
      ],
      right: [
        `SELECT city, uniqExact(if(kind = 'view', visitor, NULL)), uniqExact(if(kind = 'form', visitor, NULL)), uniqExact(if(kind = 'booking', visitor, NULL))
         FROM events WHERE source = 'реклама' AND toStartOfMonth(at) = '2029-08-01' GROUP BY city`,
        swap(["at >= '2029-08-01' AND at < '2029-09-01'", "toDate(at) BETWEEN '2029-08-01' AND '2029-08-31'"]),
      ],
      wrong: [
        `SELECT city, countIf(kind = 'view'), countIf(kind = 'form'), countIf(kind = 'booking')
         FROM events WHERE source = 'реклама' AND at >= '2029-08-01' AND at < '2029-09-01' GROUP BY city`,
        `SELECT city, uniqExactIf(visitor, kind = 'view'), uniqExactIf(visitor, kind = 'form'), uniqExactIf(visitor, kind = 'booking')
         FROM events WHERE source = 'реклама' AND at BETWEEN '2029-08-01' AND '2029-09-01' GROUP BY city`,
        // uniq считает приблизительно: ошибку видно только на большом числе людей.
        swap(["uniqExactIf(visitor, kind = 'view')", "uniqIf(visitor, kind = 'view')"]),
      ],
    },
    {
      kind: "clickhouse",
      text: `
        Кто бросает открытую форму? За всё время, по устройствам: сколько разных людей открыли форму, сколько
        забронировали и сколько это процентов от открывших, с одним знаком после точки.
        Столбцы: устройство, открыли, забронировали, процент.`,
      copy: EVENTS,
      wrong: [
        `SELECT device, countIf(kind = 'form') AS o, countIf(kind = 'booking') AS b, round(100 * b / o, 1) FROM events GROUP BY device`,
        `SELECT device, uniqExactIf(visitor, kind = 'form') AS o, uniqExactIf(visitor, kind = 'booking') AS b, round(b / o, 1) FROM events GROUP BY device`,
      ],
      right: [
        `SELECT device, sum(f) AS o, sum(b), round(100 * sum(b) / sum(f), 1)
         FROM (SELECT device, visitor, max(kind = 'form') AS f, max(kind = 'booking') AS b FROM events GROUP BY device, visitor) GROUP BY device`,
      ],
    },
    {
      kind: "script",
      text: `
        Старые события загружают в таблицу old_events. Этот код верный, но вставляет по одной строке.
        Перепишите функцию load: вставляйте пачками, не больше десяти тысяч строк в каждой.
        rows отдаёт строки по одной, client — клиент ClickHouse. Импорты не нужны.`,
      blank: BLANK,
      right: [
        `export async function load(client, rows) {
  let batch = [];
  const send = () => client.insert({ table: 'old_events', values: batch, format: 'JSONEachRow' });
  for await (const row of rows) {
    if (batch.length === 10_000) {
      await send();
      batch = [];
    }
    batch.push(row);
  }
  if (batch.length > 0) await send();
}
`,
      ],
      wrong: [
        BLANK,
        `export async function load(client, rows) {
  let batch = [];
  for await (const row of rows) {
    batch.push(row);
    if (batch.length === 10_000) {
      await client.insert({ table: 'old_events', values: batch, format: 'JSONEachRow' });
      batch = [];
    }
  }
}
`,
        `export async function load(client, rows) {
  const all = [];
  for await (const row of rows) all.push(row);
  await client.insert({ table: 'old_events', values: all, format: 'JSONEachRow' });
}
`,
        `export async function load(client, rows) {
  const all = await Array.fromAsync(rows);
  while (all.length) await client.insert({ table: 'old_events', values: all.splice(0, 10_000), format: 'JSONEachRow' });
}
`,
      ],
    },
    {
      kind: "clickhouse",
      text: `
        Свёртка замеров по часам. Создайте таблицу hourly_metrics из request_metrics. Столбцы:
        route — страница, hour — начало часа, requests — сколько было ответов, ms_sum — сумма их времени,
        slow — сколько ответов шли дольше 500 мс.`,
      facts: [
        `SELECT 'Таблицы hourly_metrics нет.' WHERE NOT EXISTS (SELECT 1 FROM system.tables WHERE database = currentDatabase() AND name = 'hourly_metrics')`,
        `SELECT 'hourly_metrics — представление: оно каждый раз заново читает сырые замеры. Нужна таблица со своими строками.'
         FROM system.tables WHERE database = currentDatabase() AND name = 'hourly_metrics' AND engine = 'View'`,
        `SELECT concat('В hourly_metrics нет столбца ', name, '.') FROM (SELECT arrayJoin(['route', 'hour', 'requests', 'ms_sum', 'slow']) AS name)
         WHERE name NOT IN (SELECT name FROM system.columns WHERE database = currentDatabase() AND table = 'hourly_metrics')`,
        `SELECT concat('Строк в hourly_metrics: ', toString(mine), ', а должно быть ', toString(expected), ': по одной на страницу и час.')
         FROM (SELECT (SELECT count() FROM hourly_metrics) AS mine, (SELECT uniqExact(route, toStartOfHour(at)) FROM request_metrics) AS expected)
         WHERE mine <> expected`,
        `SELECT concat('Не сходится час ', toString(e.hour), ', страница «', e.route, '»: ', multiIf(m.requests <> e.requests, 'requests', m.ms_sum <> e.ms_sum, 'ms_sum', 'slow'), '.')
         FROM (SELECT route, toStartOfHour(at) AS hour, count() AS requests, sum(ms) AS ms_sum, countIf(ms > 500) AS slow FROM request_metrics GROUP BY route, hour) AS e
         LEFT JOIN (SELECT route, hour, requests, ms_sum, slow FROM hourly_metrics) AS m ON m.route = e.route AND m.hour = e.hour
         WHERE m.requests <> e.requests OR m.ms_sum <> e.ms_sum OR m.slow <> e.slow
         ORDER BY e.hour LIMIT 1`,
      ],
      spoiled: [
        {
          sql: `CREATE OR REPLACE TABLE hourly_metrics ENGINE = MergeTree ORDER BY (route, hour) AS
                SELECT route, toStartOfHour(at) AS hour, count() AS requests, avg(ms) AS ms_sum, countIf(ms > 500) AS slow FROM request_metrics GROUP BY route, hour`,
          undo: `CREATE OR REPLACE TABLE hourly_metrics ENGINE = MergeTree ORDER BY (route, hour) AS
                 SELECT route, toStartOfHour(at) AS hour, count() AS requests, sum(ms) AS ms_sum, countIf(ms > 500) AS slow FROM request_metrics GROUP BY route, hour`,
        },
        {
          sql: `DROP TABLE hourly_metrics; CREATE VIEW hourly_metrics AS
                SELECT route, toStartOfHour(at) AS hour, count() AS requests, sum(ms) AS ms_sum, countIf(ms > 500) AS slow FROM request_metrics GROUP BY route, hour`,
          undo: `DROP VIEW hourly_metrics; CREATE TABLE hourly_metrics ENGINE = MergeTree ORDER BY (route, hour) AS
                SELECT route, toStartOfHour(at) AS hour, count() AS requests, sum(ms) AS ms_sum, countIf(ms > 500) AS slow FROM request_metrics GROUP BY route, hour`,
        },
      ],
      fine: [
        {
          sql: `CREATE OR REPLACE TABLE hourly_metrics ENGINE = SummingMergeTree ORDER BY (route, hour) AS
                SELECT route, toStartOfHour(at) AS hour, count() AS requests, sum(ms) AS ms_sum, countIf(ms > 500) AS slow FROM request_metrics GROUP BY route, hour`,
          undo: `CREATE OR REPLACE TABLE hourly_metrics ENGINE = MergeTree ORDER BY (route, hour) AS
                SELECT route, toStartOfHour(at) AS hour, count() AS requests, sum(ms) AS ms_sum, countIf(ms > 500) AS slow FROM request_metrics GROUP BY route, hour`,
        },
      ],
    },
    {
      kind: "clickhouse",
      needs: 5,
      text: `
        По свёртке hourly_metrics, не трогая сырые замеры: главная страница по дням, начиная с 5 сентября.
        Столбцы: день, среднее время ответа с одним знаком после точки, процент медленных ответов с двумя.
        По порядку дней.`,
      ordered: true,
      read: 30_000,
      readHint: "Считайте по hourly_metrics, а не по request_metrics.",
      copy: HOURLY,
      variants: [
        {
          what: "в одном из часов был всего один ответ, зато очень долгий",
          sql: `ALTER TABLE hourly_metrics DELETE WHERE route = 'главная' AND hour = '2029-09-06 03:00:00' SETTINGS mutations_sync = 2;
                INSERT INTO hourly_metrics (route, hour, requests, ms_sum, slow) VALUES ('главная', '2029-09-06 03:00:00', 1, 90000, 1);`,
        },
      ],
      wrong: [
        `SELECT toDate(hour) AS day, round(avg(ms_sum / requests), 1), round(100 * avg(slow / requests), 2)
         FROM hourly_metrics WHERE route = 'главная' AND hour >= '2029-09-05' GROUP BY day ORDER BY day`,
        `SELECT toDate(at) AS day, round(avg(ms), 1), round(100 * countIf(ms > 500) / count(), 2)
         FROM request_metrics WHERE route = 'главная' AND at >= '2029-09-05' GROUP BY day ORDER BY day`,
        swap(["\nORDER BY day", ""]),
      ],
    },
    {
      kind: "clickhouse",
      needs: 5,
      text: `
        Когда всё началось? Найдите в hourly_metrics первый час, в который медленных ответов главной страницы стало
        больше одного процента. Столбцы: час, процент медленных с двумя знаками. Одна строка.`,
      read: 30_000,
      readHint: "Считайте по hourly_metrics, а не по request_metrics.",
      copy: HOURLY,
      variants: [
        {
          what: "похожий всплеск был ещё в августе",
          sql: "INSERT INTO hourly_metrics (route, hour, requests, ms_sum, slow) VALUES ('главная', '2029-08-12 23:00:00', 100, 90000, 2);",
        },
      ],
      wrong: [
        `SELECT hour, round(100 * slow / requests, 2) AS share FROM hourly_metrics WHERE route = 'главная' ORDER BY share DESC LIMIT 1`,
        `SELECT min(hour), 5.94 FROM hourly_metrics WHERE route = 'главная' AND slow > 50`,
      ],
      right: [
        `SELECT min(hour), argMin(round(100 * slow / requests, 2), hour) FROM hourly_metrics WHERE route = 'главная' AND slow > requests * 0.01`,
      ],
    },
  ],
};
