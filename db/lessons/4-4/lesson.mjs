import { swap } from "../probes.mjs";

// Старые брони для этого урока не нужны: раздел работает с декабря.
const COPY = { bookings: "company_id > 0 OR created_at >= '2029-11-30 21:00:00'", companies: "1", company_people: "1" };
const booking = (id, at, company, status = "confirmed") =>
  `INSERT INTO bookings VALUES (${id}, '${at}', 1, ${company}, 'компьютер', 5, '2030-03-28', 2, 3000, 6000, '${status}', NULL, 0);`;
const company = (id, heard = "нашли сами") =>
  `INSERT INTO companies VALUES (${id}, 'Новая-${id}', '${heard}', '2029-11-01 12:00:00', '2029-11-02 12:00:00');`;
/** Человек компании, которая в марте замолчала, бронирует сам. */
const own = (id, at, status) =>
  `INSERT INTO bookings SELECT ${id}, '${at}', p.user_id, 0, 'компьютер', 5, '2030-03-28', 2, 3000, 6000, '${status}', NULL, 0
   FROM company_people AS p JOIN companies AS c ON c.id = p.company_id WHERE c.name = 'Парус-12' ORDER BY p.user_id LIMIT 1;`;
const GREENWICH = ["toDate(created_at, 'Europe/Moscow')", "toDate(created_at)"];
const KEPT = ["WHERE company_id > 0", "WHERE company_id > 0 AND status <> 'cancelled'"];
const RIPE = (months) => [`if(cohort + INTERVAL ${months} MONTH <= '2030-03-01',\n    countIf(v.month = cohort + INTERVAL ${months} MONTH),\n    NULL)`, `countIf(v.month = cohort + INTERVAL ${months} MONTH)`];

export default {
  title: "Кто вернулся",
  tasks: [
    {
      kind: "clickhouse",
      ordered: true,
      text: `
        Соберите таблицу когорт. Когорта компании — месяц её первой брони в разделе, по московскому времени.
        Для каждой когорты: сколько в ней компаний и сколько из них бронировали через месяц, через два и через три.
        Бронировала — значит, оформила хотя бы одну бронь раздела в этом месяце, даже если потом отменила.
        Данные кончаются 31 марта. Месяц, который ещё не наступил, — NULL, а не ноль.
        Столбцы: первый день месяца когорты, компаний, через месяц, через два, через три. По порядку месяцев.`,
      copy: { bookings: "company_id > 0", companies: "1" },
      variants: [
        {
          what: "одна компания начнёт в декабре, пропустит январь и дважды забронирует в феврале",
          sql: company(9001) + booking(9000001, "2029-12-20 12:00:00", 9001) + booking(9000002, "2030-02-10 12:00:00", 9001) + booking(9000003, "2030-02-11 12:00:00", 9001),
        },
        {
          what: "компания впервые забронирует в ночь на 1 февраля",
          sql: company(9002) + booking(9000004, "2030-01-31 22:30:00", 9002),
        },
        {
          what: "одна компания начнёт в ноябре и больше не вернётся",
          sql: company(9003) + booking(9000005, "2029-11-20 12:00:00", 9003),
        },
      ],
      right: [
        `WITH f AS (SELECT company_id, min(toStartOfMonth(created_at, 'Europe/Moscow')) AS c FROM bookings WHERE company_id > 0 GROUP BY company_id),
           a AS (SELECT f.c AS c, b.company_id AS id, dateDiff('month', f.c, toStartOfMonth(b.created_at, 'Europe/Moscow')) AS n FROM bookings AS b JOIN f ON f.company_id = b.company_id WHERE b.company_id > 0)
         SELECT c, uniqExact(id), if(c <= '2030-02-01', uniqExactIf(id, n = 1), NULL), if(c <= '2030-01-01', uniqExactIf(id, n = 2), NULL), if(c <= '2029-12-01', uniqExactIf(id, n = 3), NULL)
         FROM a GROUP BY c ORDER BY c`,
      ],
      traps: [
        {
          sql: swap(RIPE(1), RIPE(2), RIPE(3)),
          say: `
            Числа верные, но там, где месяц ещё не наступил, стоит ноль. Кто-нибудь прочтёт его как «все ушли». Поставьте в эти клетки NULL:
            последний полный месяц в данных — март.`,
        },
        {
          sql: swap(["SELECT DISTINCT\n      company_id", "SELECT\n      company_id"]),
          say: `
            Посчитаны брони, а не компании: в декабрьской когорте компаний всего шесть. Кто бронировал в месяце пять раз, должен войти один
            раз. Уберите повторы: DISTINCT или uniqExact.`,
        },
        {
          sql: swap(KEPT),
          say: "Потерялась компания, которая свою единственную бронь отменила. Здесь она считается: забронировать компания смогла.",
        },
        {
          sql: swap(...[1, 2, 3].map((n) => [`countIf(v.month = cohort + INTERVAL ${n} MONTH)`, `countIf(v.month >= cohort + INTERVAL ${n} MONTH)`])),
          say: "В столбец «через месяц» попали и те, кто вернулся позже. Каждый столбец — ровно свой месяц: знак равенства, а не «больше или равно».",
        },
        {
          sql: swap(GREENWICH),
          say: "Месяцы взяты по Гринвичу: бронь в ночь на 1 февраля попала в январь. Добавьте 'Europe/Moscow'.",
        },
        {
          sql: swap(...[1, 2, 3].map((n) => [`if(cohort + INTERVAL ${n} MONTH <= '2030-03-01',\n    countIf(v.month = cohort + INTERVAL ${n} MONTH),\n    NULL)`, `nullIf(countIf(v.month = cohort + INTERVAL ${n} MONTH), 0)`])),
          say: "Все нули превратились в NULL. Но если месяц уже прошёл и никто не вернулся, это настоящий ноль, его надо показать.",
        },
        {
          sql: swap(["    SELECT company_id, min(month) AS started\n    FROM visits\n    GROUP BY company_id", "    SELECT id AS company_id, toStartOfMonth(toDate(assumeNotNull(signed_at), 'Europe/Moscow')) AS started\n    FROM companies\n    WHERE signed_at IS NOT NULL"]),
          say: "Когорты собраны по месяцу договора. А нужен месяц первой брони: подписать могли в декабре, а начать в феврале.",
        },
      ],
    },
    {
      kind: "clickhouse",
      text: `
        Какая доля компаний возвращается через месяц и зависит ли это от того, откуда о нас узнали?
        Вернулась — бронировала в следующем календарном месяце после первой брони. Берите только те компании, у которых этот
        месяц уже прошёл. Отменённые брони тоже считаются, как и в первом задании.
        Откуда узнали — столбец heard в таблице companies.
        Столбцы: откуда узнали, компаний, вернулись, процент (целое число).`,
      copy: { bookings: "company_id > 0", companies: "1" },
      variants: [
        {
          what: "компания по совету забронирует в декабре и вернётся только в феврале",
          sql: company(9001, "посоветовали коллеги") + booking(9000001, "2029-12-20 12:00:00", 9001) + booking(9000002, "2030-02-10 12:00:00", 9001),
        },
        {
          what: "компания вернётся через месяц, но ту бронь отменит",
          sql: company(9002) + booking(9000003, "2029-12-20 12:00:00", 9002) + booking(9000004, "2030-01-10 12:00:00", 9002, "cancelled"),
        },
      ],
      right: [
        `WITH m AS (SELECT company_id, groupUniqArray(toStartOfMonth(created_at, 'Europe/Moscow')) AS months, arrayMin(months) AS started FROM bookings WHERE company_id > 0 GROUP BY company_id)
         SELECT c.heard, count(), countIf(has(m.months, addMonths(m.started, 1))), round(100 * countIf(has(m.months, addMonths(m.started, 1))) / count())
         FROM m JOIN companies AS c ON c.id = m.company_id WHERE m.started <= '2030-02-01' GROUP BY c.heard`,
      ],
      traps: [
        {
          sql: swap(["\nWHERE s.started < '2030-03-01'", ""]),
          say: `
            В счёт попали тринадцать мартовских компаний. Вернуться в апреле они ещё не могли, и доля из-за них занижена. Уберите когорту, у
            которой следующий месяц не прошёл.`,
        },
        {
          sql: swap(["v.month = s.started + INTERVAL 1 MONTH", "v.month > s.started"]),
          say: "Засчитаны и те, кто вернулся через два месяца или через три. Здесь нужен ровно следующий месяц.",
        },
        {
          sql: swap(KEPT),
          say: "Отменённые брони выброшены. А в этом уроке они считаются: вернулась компания или нет, видно и по ним.",
        },
      ],
    },
    {
      kind: "clickhouse",
      text: `
        Посчитайте вернувшихся по трём правилам, одной строкой.
        Правило 1: бронировала в следующем календарном месяце. Правило 2: в следующем месяце или в любом более позднем. Для обоих берите
        компании, которые начали до марта.
        Правило 3: бронировала с 30-го по 60-й день после первой брони, оба дня входят. Отсчёт от дня первой брони: тридцатый день —
        это она плюс 30. Берите только тех, у кого к 31 марта 60 дней уже прошли.
        Дни и месяцы московские, отменённые брони считаются. Начало запроса уже в заготовке: дни каждой компании и её первый день.
        Столбцы: компаний для правил 1 и 2, вернулись по правилу 1, вернулись по правилу 2, компаний для правила 3,
        вернулись по правилу 3.`,
      blank: `WITH
  days AS (
    SELECT DISTINCT
      company_id,
      toDate(created_at, 'Europe/Moscow') AS day
    FROM bookings
    WHERE company_id > 0
  ),
  starts AS (
    SELECT company_id, min(day) AS first_day
    FROM days
    GROUP BY company_id
  )
SELECT s.company_id, s.first_day, d.day
FROM starts AS s
JOIN days AS d ON d.company_id = s.company_id;
`,
      copy: { bookings: "company_id > 0", companies: "1" },
      variants: [
        {
          what: "компания начнёт 30 января и вернётся 2 февраля",
          sql: company(9001) + booking(9000001, "2030-01-30 12:00:00", 9001) + booking(9000002, "2030-02-02 12:00:00", 9001),
        },
        {
          what: "компания начнёт 10 декабря и вернётся ровно на тридцатый день",
          sql: company(9002) + booking(9000003, "2029-12-10 12:00:00", 9002) + booking(9000004, "2030-01-09 12:00:00", 9002),
        },
        {
          what: "компания начнёт 10 декабря и вернётся ровно на шестидесятый день",
          sql: company(9003) + booking(9000005, "2029-12-10 12:00:00", 9003) + booking(9000006, "2030-02-08 12:00:00", 9003),
        },
        {
          what: "компания начнёт 10 декабря и вернётся только на семьдесят пятый день",
          sql: company(9004) + booking(9000007, "2029-12-10 12:00:00", 9004) + booking(9000008, "2030-02-23 12:00:00", 9004),
        },
        {
          what: "компания забронирует дважды за декабрь и больше не вернётся",
          sql: company(9006) + booking(9000011, "2029-12-10 12:00:00", 9006) + booking(9000012, "2029-12-20 12:00:00", 9006),
        },
        {
          what: "компания начнёт 10 декабря, вернётся 19 января и ту бронь отменит",
          sql: company(9007) + booking(9000013, "2029-12-10 12:00:00", 9007) + booking(9000014, "2030-01-19 12:00:00", 9007, "cancelled"),
        },
        {
          what: "компания впервые забронирует 31 января",
          sql: company(9008) + booking(9000015, "2030-01-31 12:00:00", 9008),
        },
        {
          what: "компания впервые забронирует в ночь на 1 января, а вернётся в феврале",
          sql: company(9005) + booking(9000009, "2029-12-31 22:30:00", 9005) + booking(9000010, "2030-02-05 12:00:00", 9005),
        },
      ],
      right: [
        `WITH d AS (SELECT company_id, arraySort(groupUniqArray(toDate(created_at, 'Europe/Moscow'))) AS days, days[1] AS f FROM bookings WHERE company_id > 0 GROUP BY company_id),
           x AS (SELECT f, arrayExists(q -> dateDiff('month', f, q) = 1, days) AS a, arrayExists(q -> dateDiff('month', f, q) >= 1, days) AS b, arrayExists(q -> q - f BETWEEN 30 AND 60, days) AS c FROM d)
         SELECT countIf(f < '2030-03-01'), countIf(f < '2030-03-01' AND a), countIf(f < '2030-03-01' AND b), countIf(f <= '2030-01-30'), countIf(f <= '2030-01-30' AND c) FROM x`,
      ],
      traps: [
        {
          sql: swap(["countIf(first_day + 60 <= '2030-03-31') AS companies_3", "countIf(cohort < '2030-03-01') AS companies_3"], ["countIf(first_day + 60 <= '2030-03-31' AND in_days)", "countIf(cohort < '2030-03-01' AND in_days)"]),
          say: `
            По третьему правилу вышло 20 из 27. Но у февральских компаний к 31 марта шестьдесят дней ещё не прошли: кто-то из них вернётся в
            апреле и тоже попадёт в срок. Возьмите только тех, у кого first_day + 60 не позже 31 марта.`,
        },
        {
          sql: swap(["max(d.day BETWEEN first_day + 30\n        AND first_day + 60) AS in_days", "max(d.day > first_day AND d.day <= first_day + 60) AS in_days"]),
          say: "По третьему правилу засчитаны и те, кто вернулся раньше тридцатого дня. Срок начинается с тридцатого.",
        },
        {
          sql: swap(["d.day BETWEEN first_day + 30\n        AND first_day + 60", "d.day >= first_day + 30"]),
          say: "По третьему правилу засчитаны и те, кто вернулся позже шестидесятого дня. У срока есть и конец: first_day + 60.",
        },
        {
          sql: swap(["d.day BETWEEN first_day + 30\n        AND first_day + 60", "d.day >= first_day + 30 AND d.day < first_day + 60"]),
          say: "Шестидесятый день не вошёл в срок. По условию оба крайних дня входят.",
        },
        {
          sql: swap(["countIf(first_day + 60 <= '2030-03-31') AS companies_3", "countIf(first_day < '2030-02-01') AS companies_3"], ["countIf(first_day + 60 <= '2030-03-31' AND in_days)", "countIf(first_day < '2030-02-01' AND in_days)"]),
          say: "Для третьего правила взят весь январь. Но у начавших 31 января шестидесятый день — 1 апреля, он ещё не наступил. Проверяйте first_day + 60.",
        },
        {
          sql: swap(["toStartOfMonth(d.day) > cohort", "d.day > first_day"]),
          say: "По второму правилу засчитана вторая бронь в том же месяце. Вернулась — значит, в следующем месяце или позже: сравнивайте месяцы, а не дни.",
        },
        {
          sql: swap(["toStartOfMonth(d.day)\n        = cohort + INTERVAL 1 MONTH", "toMonth(d.day) = toMonth(first_day) + 1"]),
          say: "Сравнены номера месяцев, а после декабря идёт январь: 12 + 1 — это 13. Берите дату: toStartOfMonth и INTERVAL 1 MONTH.",
        },
        {
          sql: swap(KEPT),
          say: "Отменённые брони выброшены. А в этом уроке они считаются: вернулась компания или нет, видно и по ним.",
        },
        {
          sql: swap(GREENWICH),
          say: "Дни взяты по Гринвичу: бронь в ночь на 1 января попала в декабрь. Добавьте 'Europe/Moscow'.",
        },
      ],
    },
    {
      kind: "clickhouse",
      ordered: true,
      text: `
        Составьте список для Киры: какие компании раньше бронировали через раздел, а в марте — ни разу. Отменённая бронь раздела
        тоже считается: компания заходила и помнит о нём.
        Рядом напишите, сколько броней в марте люди этой компании сделали сами, мимо раздела. Кто в какой компании работает,
        сказано в таблице company_people: user_id — это guest_id из bookings. Бронь мимо раздела — та, у которой company_id = 0.
        Отменённые брони мимо раздела не считайте. Тестовых среди них нет.
        Столбцы: название компании, день последней брони раздела, броней мимо раздела в марте. По дню последней брони.`,
      copy: COPY,
      variants: [
        {
          what: "ещё одна компания забронирует в январе и замолчит, а в списке сотрудников у неё никого нет",
          sql: company(9001) + booking(9000001, "2030-01-15 12:00:00", 9001),
        },
        {
          what: "человек «Паруса-12» в марте забронирует сам и отменит",
          sql: own(9000002, "2030-03-15 12:00:00", "cancelled"),
        },
        {
          what: "компания забронирует через раздел в ночь на 1 марта",
          sql: company(9002) + booking(9000003, "2030-02-28 22:30:00", 9002),
        },
        {
          what: "компания забронирует в январе, а потом в марте, но мартовскую бронь отменит",
          sql: company(9003) + booking(9000004, "2030-01-15 12:00:00", 9003) + booking(9000005, "2030-03-10 12:00:00", 9003, "cancelled"),
        },
      ],
      right: [
        `SELECT c.name, max(toDate(b.created_at, 'Europe/Moscow')) AS d,
           (SELECT 1) * any(o.n)
         FROM bookings AS b JOIN companies AS c ON c.id = b.company_id
         LEFT JOIN (SELECT p.company_id AS id, countIf(x.status = 'confirmed' AND x.created_at >= '2030-02-28 21:00:00') AS n FROM company_people AS p JOIN bookings AS x ON x.guest_id = p.user_id WHERE x.company_id = 0 GROUP BY id) AS o ON o.id = c.id
         WHERE b.company_id > 0 GROUP BY c.name HAVING d < '2030-03-01' ORDER BY d`,
      ],
      wrong: [swap(["ORDER BY g.last_day", "ORDER BY g.last_day DESC"])],
      traps: [
        {
          sql: swap(["\n      AND toDate(b.created_at, 'Europe/Moscow')\n        >= '2030-03-01'", ""]),
          say: "Список верный, а в последнем столбце — брони мимо раздела за всё время. Кире важен март: добавьте условие на дату.",
        },
        {
          sql: swap(["\n      AND b.status <> 'cancelled'", ""]),
          say: "Среди броней мимо раздела есть отменённые. Кире они не нужны: человек так и не приехал.",
        },
        {
          sql: swap(GREENWICH, ["toDate(b.created_at, 'Europe/Moscow')", "toDate(b.created_at)"]),
          say: "Дни взяты по Гринвичу: бронь в ночь на 1 марта попала в февраль, и компания оказалась в списке зря. Добавьте 'Europe/Moscow'.",
        },
        {
          sql: swap(["    WHERE company_id > 0\n", "    WHERE company_id > 0 AND status <> 'cancelled'\n"]),
          say: "Последний день посчитан без отменённых броней раздела. А компания, которая в марте бронировала и отменила, о разделе помнит: звонить ей незачем.",
        },
        {
          sql: swap(["LEFT JOIN own", "JOIN own"], ["WHERE b.company_id = 0\n", "WHERE b.company_id > 0\n"]),
          say: `
            Список пуст. Частых причин две. Либо условие в WHERE выбросило немартовские брони ещё до группировки, и считать стало нечего: последний
            день ищут по всем броням, а с мартом сравнивают в HAVING. Либо в последнем столбце взяты брони раздела, а их в марте у этих компаний
            нет: мимо раздела — это company_id = 0.`,
        },
        {
          sql: swap(["    HAVING last_day < '2030-03-01'\n", ""]),
          say: "В списке все сорок компаний. Оставьте те, у которых последняя бронь раздела была раньше марта: условие на max пишут в HAVING.",
        },
        {
          sql: swap(["    HAVING last_day < '2030-03-01'\n", ""], ["    WHERE company_id > 0\n    GROUP BY company_id\n", "    WHERE company_id > 0 AND toDate(created_at, 'Europe/Moscow') < '2030-03-01'\n    GROUP BY company_id\n"]),
          say: `
            В списке все, кто бронировал до марта, даже если в марте они бронировали снова. Условие в WHERE спрятало мартовские брони. Найдите
            последний день по всем броням, а потом сравните его с мартом в HAVING.`,
        },
      ],
    },
  ],
};
