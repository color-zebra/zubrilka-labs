// Последний шаг: убирает промежуточные таблицы и сверяет данные с числами курса «Продуктовая аналитика».
// Не сошлось хоть одно — урок не откроется: лучше ошибка здесь, чем верное решение, которое проверка не приняла.
const WEEK = "toDate(created_at, 'Europe/Moscow') BETWEEN '2030-03-04' AND '2030-03-10'";
const GUESTS = "company_id = 0 AND NOT is_test AND status <> 'cancelled'";
const SHOWN = `(SELECT test, version, visitor_id, toDate(min(at), 'Europe/Moscow') AS day FROM experiments WHERE test LIKE 'форма%' GROUP BY test, version, visitor_id)`;
const BOOKED = `(SELECT visitor, min(toDate(at, 'Europe/Moscow')) AS day FROM events WHERE kind = 'booking' AND at >= '2030-03-03 21:00:00' GROUP BY visitor)`;
const FIRST = `(SELECT company_id, min(toStartOfMonth(created_at, 'Europe/Moscow')) AS cohort FROM bookings WHERE company_id > 0 GROUP BY company_id)`;
const nights = (condition) => `
  SELECT groupArray(n) FROM (
    SELECT toStartOfMonth(check_in) AS month, sum(nights) AS n FROM bookings
    WHERE status <> 'cancelled' AND check_in >= '2029-09-01'
      AND guest_id IN (SELECT user_id FROM company_people JOIN companies ON companies.id = company_people.company_id WHERE ${condition})
    GROUP BY month ORDER BY month)`;
const START = "company_id IN (SELECT company_id FROM bookings WHERE company_id > 0)";

const CHECKS = [
  ["старые события", "SELECT count(), toString(sum(sipHash64(at, kind, visitor, apartment_id, city, source, device, booking_id))) FROM events WHERE visitor < 20000000", [9722164, "8582257853948678937"]],
  ["старые брони", "SELECT count(), max(id) FROM bookings WHERE created_at < '2029-09-10 05:00:00'", [1822781, 1822781]],
  ["брони гостей за 4–10 марта: все строки, без отменённых и тестовых, с телефона", `SELECT countIf(company_id = 0), countIf(${GUESTS}), countIf(${GUESTS} AND device = 'телефон') FROM bookings WHERE ${WEEK}`, [15100, 14000, 5700]],
  ["счётчик за 4–10 марта", "SELECT count() FROM counter_bookings WHERE toDate(at, 'Europe/Moscow') <= '2030-03-10'", [10780]],
  ["кого не увидел счётчик", `SELECT countIf(consent AND NOT counter_loaded), countIf(NOT consent), countIf(consent AND counter_loaded AND booking_id NOT IN (SELECT booking_id FROM counter_bookings))
    FROM booking_pages WHERE booking_id IN (SELECT id FROM bookings WHERE ${WEEK} AND ${GUESTS})`, [1540, 1260, 420]],
  ["реклама: метки и правило кабинета", `SELECT (SELECT count() FROM booking_pages WHERE utm_source = 'vk' AND booking_id IN (SELECT id FROM bookings WHERE ${WEEK})),
    (SELECT uniqExact(b.id) FROM bookings AS b JOIN ad_clicks AS c ON c.guest_id = b.guest_id WHERE ${WEEK} AND ${GUESTS} AND c.at <= b.created_at AND c.at >= b.created_at - INTERVAL 30 DAY)`, [1680, 2350]],
  ["путь компаний", "SELECT count(requested_at), countIf(isNotNull(requested_at) AND isNotNull(signed_at)), (SELECT uniqExact(company_id) FROM bookings WHERE company_id > 0) FROM companies", [96, 58, 40]],
  ["договоры за 45 дней по месяцам запроса", "SELECT groupArray((n, s)) FROM (SELECT toStartOfMonth(requested_at, 'Europe/Moscow') AS m, count() AS n, countIf(dateDiff('day', requested_at, signed_at) <= 45) AS s FROM companies WHERE isNotNull(requested_at) GROUP BY m ORDER BY m)", [[[20, 15], [24, 18], [26, 18], [26, 7]]]],
  ["когорты", `SELECT groupArray(n) FROM (SELECT f.cohort AS c, toStartOfMonth(b.created_at, 'Europe/Moscow') AS m, uniqExact(b.company_id) AS n FROM bookings AS b JOIN ${FIRST} AS f USING company_id WHERE b.company_id > 0 GROUP BY c, m ORDER BY c, m)`, [[6, 6, 5, 5, 9, 7, 6, 12, 9, 13]]],
  ["ночи подключённых, сентябрь — март", nights(START), [[680, 640, 600, 1000, 1300, 1800, 2400]]],
  ["ночи ждущих, сентябрь — март", nights("isNull(signed_at)"), [[565, 535, 500, 450, 475, 525, 600]]],
  ["ночи подписавших без броней, ноябрь и март", `SELECT [r[3], r[7]] FROM (SELECT (${nights(`isNotNull(signed_at) AND NOT (${START})`)}) AS r)`, [[200, 240]]],
  ["оборот подключённых за март", `SELECT sum(amount) FROM bookings WHERE status <> 'cancelled' AND toStartOfMonth(check_in) = '2030-03-01' AND guest_id IN (SELECT user_id FROM company_people WHERE ${START})`, [10200000]],
  ["форма раздела", "SELECT uniqExactIf(draft_id, name = 'company_booking_started'), uniqExactIf(draft_id, step = 'residents'), uniqExactIf(draft_id, step = 'payment'), uniqExactIf(draft_id, name = 'company_booking_created') FROM section_events", [240, 230, 160, 150]],
  ["первая неделя раздела", "SELECT count(), uniqExact(booking_id), uniqExact(event_id) FROM section_events WHERE name = 'company_booking_created' AND sent_by = 'браузер'", [37, 31, 33]],
  ["вторник раздела", `SELECT uniqExact(visitor_id), uniqExactIf(user_id, company_id > 0), uniqExactIf(company_id, company_id > 0) FROM section_events WHERE toDate(occurred_at, 'Europe/Moscow') = '2030-03-12'`, [100, 48, 22]],
  ["оба запуска формы: люди и брони того же дня", `SELECT groupArray((n, b)) FROM (SELECT test, version, count() AS n, countIf(b.day = s.day) AS b FROM ${SHOWN} AS s LEFT JOIN ${BOOKED} AS b ON b.visitor = s.visitor_id GROUP BY test, version ORDER BY test, version DESC)`, [[[5740, 2985], [5260, 3051], [11040, 5741], [10960, 6028]]]],
  ["третий день второго запуска", `SELECT groupArray((n, b)) FROM (SELECT version, count() AS n, countIf(b.day = s.day) AS b FROM ${SHOWN} AS s LEFT JOIN ${BOOKED} AS b ON b.visitor = s.visitor_id WHERE test LIKE '%2' AND s.day <= '2030-03-13' GROUP BY version ORDER BY version DESC)`, [[[2300, 1196], [2300, 1288]]]],
  ["старые телефоны во втором запуске", `SELECT groupArray((n, b)) FROM (SELECT version, count() AS n, countIf(b.day = s.day) AS b FROM ${SHOWN} AS s JOIN browsers AS r USING visitor_id LEFT JOIN ${BOOKED} AS b ON b.visitor = s.visitor_id WHERE test LIKE '%2' AND r.phone = 'старый' GROUP BY version ORDER BY version DESC)`, [[[900, 441], [900, 369]]]],
  ["пропавшие из первого запуска", "SELECT uniqExact(visitor), uniqExactIf(visitor, visitor % 2 = 1) FROM events WHERE kind = 'form' AND device = 'телефон' AND toDate(at, 'Europe/Moscow') BETWEEN '2030-03-04' AND '2030-03-10' AND visitor NOT IN (SELECT visitor_id FROM experiments)", [480, 480]],
  ["нажатия на подборку, процентов", `SELECT groupArray(p) FROM (SELECT first_seen < '2030-02-24 21:00:00' AS was, intDiv(dateDiff('day', toDate('2030-02-25'), toDate(at, 'Europe/Moscow')), 7) AS week, round(100 * uniqExactIf(visitor_id, kind = 'нажатие') / uniqExact(visitor_id)) AS p
    FROM experiments JOIN browsers USING visitor_id WHERE version = 'с подборкой' GROUP BY was, week ORDER BY was, week)`, [[5, 5, 5, 9, 6, 5]]],
];

export default async function apply({ clickhouse }) {
  const ask = async (query) => (await (await clickhouse.query({ query, format: "JSONCompact" })).json()).data;
  for (const [table] of await ask("SELECT name FROM system.tables WHERE database = currentDatabase() AND name LIKE 'raw_%'")) await clickhouse.command({ query: `DROP TABLE ${table} SYNC` });
  const wrong = [];
  for (const [what, query, expected] of CHECKS) {
    const [row] = await ask(query);
    if (JSON.stringify(row) !== JSON.stringify(expected)) wrong.push(`${what}: ${JSON.stringify(row)} вместо ${JSON.stringify(expected)}`);
  }
  if (wrong.length) throw new Error(`данные не сошлись.\n${wrong.join("\n")}`);
}
