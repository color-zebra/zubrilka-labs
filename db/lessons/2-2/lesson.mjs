import { swap } from "../probes.mjs";

const indexOn = (table, column) => `
  SELECT 'Нет индекса, который начинается со столбца ${column} таблицы ${table}.'
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_index AS i
    JOIN pg_attribute AS a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
    WHERE i.indrelid = '${table}'::regclass AND a.attname = '${column}' AND i.indisvalid AND i.indpred IS NULL)`;
export default {
  title: "Планы и отчёт хозяина",
  tasks: [
    {
      kind: "query",
      ordered: true,
      ready: `
        SELECT 'Счётчики почти пусты. Сначала дайте базе поработать: lab load запросы'
        WHERE (SELECT COALESCE(max(calls), 0) < 1000 FROM pg_stat_statements WHERE query LIKE 'SELECT id, title, price%')`,
      text: `
        Три запроса, на которые база потратила больше всего времени в сумме: текст запроса и число вызовов.
        Первым — самый затратный. Перед этим дайте базе поработать: lab load запросы.`,
      prepare: { load: "запросы" },
      wrong: ["SELECT query, calls FROM pg_stat_statements ORDER BY mean_exec_time DESC LIMIT 3"],
    },
    {
      kind: "state",
      text: `
        У двух внешних ключей нет индекса, а он нужен: один — самому затратному запросу из задания 1,
        другой — отчёту хозяина из задания 4. Постройте оба.`,
      facts: [indexOn("payments", "booking_id"), indexOn("apartments", "owner_id")],
    },
    {
      kind: "query",
      ordered: false,
      text: `
        Сколько платежей прошло 9 сентября 2029 года по московскому времени и на какую сумму.
        Возвраты — тоже платежи, с минусом. Запрос должен прочитать не больше 100 страниц.`,
      prepare: { sql: "CREATE INDEX payments_paid_at_idx ON payments (paid_at);" },
      pages: 100,
      pagesHint: "Есть ли индекс по paid_at и не спрятан ли столбец внутри функции?",
      wrong: [
        "SELECT count(*), sum(amount) FROM payments WHERE paid_at >= '2029-09-09' AND paid_at < '2029-09-10'",
        "SELECT count(*), sum(amount) FROM payments WHERE (paid_at AT TIME ZONE 'Europe/Moscow')::date = '2029-09-09'",
        `SELECT count(*), sum(amount) FROM payments WHERE paid_at BETWEEN '2029-09-09 00:00+03' AND '2029-09-09 23:59:59+03'`,
        `SELECT count(*), sum(amount) FROM payments WHERE paid_at BETWEEN '2029-09-09 00:00+03' AND '2029-09-10 00:00+03'`,
      ],
      right: [
        `SELECT count(*), sum(amount) FROM payments
         WHERE paid_at >= timestamp '2029-09-09' AT TIME ZONE 'Europe/Moscow'
           AND paid_at < timestamp '2029-09-10' AT TIME ZONE 'Europe/Moscow'`,
      ],
      variants: [
        {
          what: "платёж пройдёт за полсекунды до полуночи",
          sql: "INSERT INTO payments (id, booking_id, amount, paid_at) VALUES (999000001, 1, 500, '2029-09-09 23:59:59.5+03')",
        },
        {
          what: "платёж пройдёт ровно в полночь, уже 10 сентября",
          sql: "INSERT INTO payments (id, booking_id, amount, paid_at) VALUES (999000002, 1, 500, '2029-09-10 00:00+03')",
        },
      ],
    },
    {
      kind: "query",
      ordered: true,
      needs: 2,
      text: `
        Отчёт хозяина 2 за лето 2029 года, по дню заезда: номер квартиры, название, доход.
        Сначала самые доходные, при равном доходе — меньший номер. Не больше 3000 страниц.`,
      pages: 3000,
      pagesHint: "Посмотрите, во что в плане превратилось условие на день заезда.",
      wrong: [
        `SELECT a.id, a.title, sum(p.amount) FROM apartments a JOIN bookings b ON b.apartment_id = a.id
         JOIN payments p ON p.booking_id = b.id
         WHERE a.owner_id = 2 AND to_char(b.check_in, 'YYYY-MM') IN ('2029-06', '2029-07', '2029-08')
         GROUP BY a.id ORDER BY 3 DESC, 1`,
        `SELECT a.id, a.title, sum(p.amount) FROM apartments a JOIN bookings b ON b.apartment_id = a.id
         JOIN payments p ON p.booking_id = b.id
         WHERE a.owner_id = 2 AND b.check_in >= '2029-06-01' AND b.check_in <= '2029-09-01'
         GROUP BY a.id ORDER BY 3 DESC, 1`,
      ],
      right: [
        swap(["AND b.check_in >= '2029-06-01'\n  AND b.check_in < '2029-09-01'", "AND b.check_in BETWEEN '2029-06-01' AND '2029-08-31'"]),
      ],
    },
    {
      kind: "query",
      ordered: true,
      text: `
        Следующие 20 платежей в списке бухгалтерии: id, paid_at, amount. Список идёт от новых к старым,
        при одинаковом времени — от большего номера к меньшему. Последним на экране был платёж 2130542,
        он прошёл 2029-09-10 02:32:09+00. Без OFFSET, не больше 40 страниц.`,
      pages: 40,
      pagesHint: "Есть ли индекс по paid_at?",
      wrong: [
        "SELECT id, paid_at, amount FROM payments WHERE paid_at < '2029-09-10 02:32:09+00' ORDER BY paid_at DESC, id DESC LIMIT 20",
        "SELECT id, paid_at, amount FROM payments WHERE id < 2130542 ORDER BY paid_at DESC, id DESC LIMIT 20",
      ],
      right: [
        `SELECT id, paid_at, amount FROM payments
         WHERE paid_at <= '2029-09-10 02:32:09+00' AND (paid_at < '2029-09-10 02:32:09+00' OR id < 2130542)
         ORDER BY paid_at DESC, id DESC LIMIT 20`,
      ],
      variants: [
        {
          what: "в ту же секунду пройдёт ещё один платёж",
          sql: "INSERT INTO payments (id, booking_id, amount, paid_at) VALUES (999000001, 1, 500, '2029-09-10 02:32:09+00')",
        },
        {
          what: "банк пришлёт платёж с большим номером, но более ранним временем",
          sql: "INSERT INTO payments (id, booking_id, amount, paid_at) VALUES (999000002, 1, 500, '2029-09-10 02:30:00+00')",
        },
      ],
    },
    {
      kind: "state",
      text: `
        Материализованное представление owner_income: доход каждого хозяина за каждый месяц, по дню платежа.
        Столбцы: owner_id, month (первый день месяца, date), income. Месяц — по времени сервера, не по московскому. Оно должно обновляться, не закрывая чтение.`,
      rules: [
        {
          what: "обновить представление через REFRESH MATERIALIZED VIEW CONCURRENTLY",
          sql: "REFRESH MATERIALIZED VIEW CONCURRENTLY owner_income",
        },
      ],
      facts: [
        `WITH fresh AS (
           SELECT a.owner_id, date_trunc('month', p.paid_at)::date AS month, sum(p.amount) AS income
           FROM payments AS p
           JOIN bookings AS b ON b.id = p.booking_id
           JOIN apartments AS a ON a.id = b.apartment_id
           WHERE a.owner_id IN (2, 377, 1362, 4085)
           GROUP BY a.owner_id, 2
         ), mine AS (
           SELECT owner_id, month::date, income FROM owner_income WHERE owner_id IN (2, 377, 1362, 4085)
         ), wrong AS (
           (TABLE fresh EXCEPT TABLE mine) UNION ALL (TABLE mine EXCEPT TABLE fresh)
         )
         SELECT format('Доход не сходится с платежами: например, хозяин %s, месяц %s.', owner_id, month)
         FROM wrong ORDER BY owner_id, month LIMIT 1`,
      ],
    },
  ],
};
