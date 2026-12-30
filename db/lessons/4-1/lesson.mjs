import { swap } from "../probes.mjs";

const SECTION = { bookings: "company_id > 0", section_events: "1" };
const FROM_BROWSER = "name = 'company_booking_created' AND sent_by = 'браузер'";
const WEEK = "toDate(created_at, 'Europe/Moscow') BETWEEN '2030-03-06' AND '2030-03-12'";
const counts = ({ base = `company_id > 0 AND ${WEEK}`, events = FROM_BROWSER, last = "uniqExact(booking_id)" }) =>
  `SELECT (SELECT count() FROM bookings WHERE ${base}), count(), ${last} FROM section_events WHERE ${events}`;

// Готовая половина четвёртого задания: счёт по браузерам. Склейку пишет ученик.
const BY_BROWSER = `WITH
  made AS (
    SELECT booking_id, visitor_id, user_id, occurred_at
    FROM section_events
    WHERE name = 'company_booking_created'
      AND sent_by = 'сервер'
      AND toDate(occurred_at, 'Europe/Moscow')
        BETWEEN '2030-03-06' AND '2030-03-12'
  ),
  by_browser AS (
    SELECT visitor_id, min(occurred_at) AS first_view
    FROM section_events
    WHERE name = 'apartment_viewed'
    GROUP BY visitor_id
  )
SELECT
  count() AS bookings,
  countIf(b.first_view > 0
    AND b.first_view < m.occurred_at) AS same_browser
FROM made AS m
LEFT JOIN by_browser AS b ON b.visitor_id = m.visitor_id;
`;
const solved4 = (owners, { check = "p.first_view > 0 AND ", person = "if(e.user_id > 0, e.user_id, o.owner)" } = {}) =>
  BY_BROWSER.replace(
    "  )\nSELECT\n",
    `  ),
  owners AS (${owners}),
  by_person AS (
    SELECT ${person} AS person, min(e.occurred_at) AS first_view
    FROM section_events AS e LEFT JOIN owners AS o ON o.visitor_id = e.visitor_id
    WHERE e.name = 'apartment_viewed' GROUP BY person
  )
SELECT
`,
  )
    .replace("AS same_browser\n", `AS same_browser,\n  countIf(${check}p.first_view < m.occurred_at) AS same_person\n`)
    .replace("m.visitor_id;", "m.visitor_id\nLEFT JOIN by_person AS p ON p.person = m.user_id;");
const ONE_OWNER = "SELECT visitor_id, max(user_id) AS owner FROM section_events WHERE user_id > 0 GROUP BY visitor_id HAVING uniqExact(user_id) = 1";

export default {
  title: "37 событий вместо 36",
  tasks: [
    {
      kind: "clickhouse",
      text: `
        Первая неделя плана событий: с 6 по 12 марта 2030 года, дни московские.
        Одной строкой: сколько броней компаний в таблице bookings, сколько событий о создании брони прислал браузер
        и о скольких разных бронях эти события.
        Бронь компании — та, у которой company_id больше нуля. Событие — строка section_events, где
        name = 'company_booking_created' и sent_by = 'браузер'.
        Столбцы: броней в базе, событий, броней с событием.`,
      copy: SECTION,
      variants: [
        {
          what: "страницу «Готово» обновят ещё раз",
          sql: `INSERT INTO section_events SELECT 2000001, occurred_at + 60, name, visitor_id, user_id, company_id, draft_id, booking_id, step, device, sent_by, version
                FROM section_events WHERE ${FROM_BROWSER} ORDER BY event_id LIMIT 1;`,
        },
        {
          what: "появится бронь, о которой браузер промолчал",
          sql: "INSERT INTO bookings SELECT 9000001, '2030-03-10 12:00:00', guest_id, company_id, device, apartment_id, check_in, nights, price, amount, status, NULL, 0 FROM bookings WHERE company_id > 0 ORDER BY id LIMIT 1;",
        },
      ],
      right: [
        `SELECT a.n, e.n, e.u FROM (SELECT count() AS n FROM bookings WHERE company_id > 0 AND created_at >= '2030-03-05 21:00:00' AND created_at < '2030-03-12 21:00:00') AS a,
           (SELECT count() AS n, count(DISTINCT booking_id) AS u FROM section_events WHERE ${FROM_BROWSER}) AS e`,
      ],
      traps: [
        {
          sql: counts({ last: "uniqExact(event_id)" }),
          say: `
            Третье число — 33. Столько разных номеров у событий, но не столько броней. Повтор отправки приходит с прежним номером
            события, а обновлённая страница придумывает новый. Посчитайте разные номера броней.`,
        },
        {
          sql: counts({ last: "uniqExact(booking_id)" }).replace("), count(), ", "), uniqExact(event_id), "),
          say: `
            Второе число — 33. Это разные номера событий: четыре повторные отправки уже сложились. Артём сравнивал все пришедшие события, их
            считает count().`,
        },
        {
          sql: `SELECT count(), count(), uniqExact(b.id) FROM bookings AS b JOIN section_events AS e ON e.booking_id = b.id WHERE b.company_id > 0 AND ${FROM_BROWSER}`,
          say: `
            Первое число повторяет второе. После JOIN бронь стоит в стольких строках, сколько у неё событий, а брони без событий пропали.
            Посчитайте брони отдельным запросом, до соединения.`,
        },
        {
          sql: counts({ last: "count()" }),
          say: "Третье число повторяет второе: посчитаны все события, а нужны разные брони.",
        },
        {
          sql: counts({ base: "company_id > 0 AND toDate(created_at) BETWEEN '2030-03-06' AND '2030-03-12'" }),
          say: `
            Броней в базе вышло 35 — это неделя по Гринвичу. Московский день начинается на три часа раньше: добавьте в toDate
            второй аргумент, 'Europe/Moscow'.`,
        },
        {
          sql: counts({ events: "name = 'company_booking_created'" }),
          say: "Событий слишком много: сюда попали и те, что пишет сервер. Оставьте только присланные браузером: sent_by = 'браузер'.",
        },
        {
          sql: counts({ base: WEEK }),
          say: "Броней в базе слишком много: вместе с компаниями посчитаны обычные гости. У брони компании company_id больше нуля.",
        },
      ],
    },
    {
      kind: "clickhouse",
      text: `
        Найдите брони компаний за ту же неделю, 6–12 марта, с событиями которых что-то не так.
        Столбцы: номер брони и что случилось — «потеряна», если браузер не прислал ни одного события, или «повтор»,
        если прислал больше одного.`,
      copy: SECTION,
      variants: [
        {
          what: "событие одной брони придёт в третий раз",
          sql: `INSERT INTO section_events SELECT 2000001, max(occurred_at) + 60, any(name), any(visitor_id), any(user_id), any(company_id), any(draft_id), booking_id, any(step), any(device), any(sent_by), any(version)
                FROM section_events WHERE ${FROM_BROWSER} GROUP BY booking_id HAVING count() > 1 ORDER BY booking_id LIMIT 1;`,
        },
        {
          what: "потеряется событие ещё одной брони",
          sql: "INSERT INTO bookings SELECT 9000001, '2030-03-10 12:00:00', guest_id, company_id, device, apartment_id, check_in, nights, price, amount, status, NULL, 0 FROM bookings WHERE company_id > 0 ORDER BY id LIMIT 1;",
        },
      ],
      right: [
        `SELECT id, 'потеряна' FROM bookings WHERE company_id > 0 AND ${WEEK} AND id NOT IN (SELECT booking_id FROM section_events WHERE ${FROM_BROWSER})
         UNION ALL SELECT booking_id, 'повтор' FROM section_events WHERE ${FROM_BROWSER} GROUP BY booking_id HAVING count() > 1`,
        `SELECT b.id, 'потеряна' FROM bookings AS b LEFT ANTI JOIN (SELECT booking_id FROM section_events WHERE ${FROM_BROWSER}) AS e ON e.booking_id = b.id WHERE b.company_id > 0 AND ${WEEK}
         UNION ALL SELECT booking_id, 'повтор' FROM section_events WHERE ${FROM_BROWSER} GROUP BY booking_id HAVING count() > 1`,
      ],
      wrong: [`SELECT id, 'потеряна' FROM bookings WHERE company_id > 0 AND ${WEEK}`],
      traps: [
        {
          sql: swap(["seen.times = 0", "seen.times IS NULL"], ["seen.times <> 1", "(seen.times IS NULL OR seen.times > 1)"]),
          say: `
            Повторы найдены, а потерянных нет ни одной. Есть три частые причины. Вместо LEFT JOIN стоит JOIN. Или условие на события написано
            в WHERE после соединения: оно выбрасывает брони без пары. Или пустую пару ищут не так: в ClickHouse там не NULL, а ноль, и count()
            засчитывает такую строку за одну.`,
        },
        {
          sql: `SELECT booking_id, if(count() > 0, 'повтор', '') FROM section_events WHERE ${FROM_BROWSER} GROUP BY event_id, booking_id HAVING count() > 1`,
          say: `
            Найдены только четыре повтора: у них одинаковый номер события. Ещё два повтора пришли с новым номером, считайте события у каждой
            брони. И добавьте потерянные.`,
        },
        {
          sql: swap(["\n    AND sent_by = 'браузер'", ""]),
          say: "Повторов слишком много, а потерянных нет: вместе с событиями браузера посчитаны события сервера. Оставьте sent_by = 'браузер'.",
        },
        {
          sql: swap([", 'Europe/Moscow'", ""]),
          say: "Почти: неделя взята по Гринвичу, и ночные брони попали не в свой день. Добавьте в toDate второй аргумент, 'Europe/Moscow'.",
        },
        {
          sql: `SELECT id, 'потеряна' FROM bookings WHERE company_id > 0 AND ${WEEK} AND id NOT IN (SELECT booking_id FROM section_events WHERE ${FROM_BROWSER})`,
          say: "Пять потерянных найдены верно. Теперь добавьте те брони, о которых событие пришло больше одного раза.",
        },
        {
          sql: `SELECT id, 'потеряна' FROM bookings WHERE company_id > 0 AND ${WEEK} AND id NOT IN (SELECT booking_id FROM section_events WHERE ${FROM_BROWSER})
                UNION ALL SELECT any(booking_id), 'повтор' FROM section_events WHERE ${FROM_BROWSER} GROUP BY event_id HAVING count() > 1`,
          say: `
            Повторов найдено четыре из шести. Вы искали одинаковые номера событий, а обновлённая страница даёт событию новый номер.
            Считайте события у каждой брони.`,
        },
      ],
    },
    {
      kind: "clickhouse",
      text: `
        Кто пользовался разделом для компаний во вторник, 12 марта, по московскому времени? Подойдёт любое событие за этот день.
        Своих и роботов не считаем. Свои — люди из таблицы staff. Робот в таблице browsers называет себя не Mozilla: смотрите
        столбец agent.
        Столбцы: браузеров, вошедших людей, компаний, браузеров, с которых никто не вошёл.`,
      copy: { section_events: "1", browsers: "visitor_id >= 30000000", staff: "1" },
      variants: [
        {
          what: "придёт ещё один робот, а в поддержку возьмут нового человека",
          sql: `INSERT INTO browsers VALUES (31000009, '2030-03-12 09:00:00', '', 'PriceBot/3.0');
                INSERT INTO section_events VALUES (2000001, '2030-03-12 09:00:00', 'company_page_opened', 31000009, 0, 0, 0, 0, '', 'компьютер', 'браузер', 1);
                INSERT INTO staff VALUES (900077);
                INSERT INTO section_events VALUES (2000002, '2030-03-12 09:00:00', 'company_page_opened', 31200779, 900077, 0, 0, 0, '', 'компьютер', 'браузер', 1);`,
        },
        {
          what: "человек посмотрит раздел 12 марта без входа, а войдёт с того же браузера 14-го",
          sql: `INSERT INTO browsers VALUES (30999005, '2030-03-12 09:00:00', '', 'Mozilla/5.0');
                INSERT INTO section_events VALUES (2000003, '2030-03-12 09:00:00', 'company_page_opened', 30999005, 0, 0, 0, 0, '', 'компьютер', 'браузер', 1);
                INSERT INTO section_events VALUES (2000004, '2030-03-14 09:00:00', 'user_logged_in', 30999005, 781, 1, 0, 0, '', 'компьютер', 'сервер', 1);`,
        },
      ],
      right: [
        swap(["visitor_id NOT IN (\n    SELECT visitor_id\n    FROM browsers\n    WHERE agent NOT LIKE 'Mozilla%'\n  )", "visitor_id IN (SELECT visitor_id FROM browsers WHERE agent LIKE 'Mozilla%')"]),
        `WITH ours AS (SELECT visitor_id FROM section_events WHERE user_id IN (SELECT user_id FROM staff) UNION ALL SELECT visitor_id FROM browsers WHERE agent NOT LIKE 'Mozilla%'),
           seen AS (SELECT visitor_id, max(user_id) AS u FROM section_events WHERE toDate(occurred_at, 'Europe/Moscow') = '2030-03-12' AND visitor_id NOT IN (SELECT visitor_id FROM ours) GROUP BY visitor_id)
         SELECT (SELECT count() FROM seen),
           (SELECT uniqExact(user_id) FROM section_events WHERE user_id > 0 AND visitor_id IN (SELECT visitor_id FROM seen) AND toDate(occurred_at, 'Europe/Moscow') = '2030-03-12'),
           (SELECT uniqExact(company_id) FROM section_events WHERE company_id > 0 AND visitor_id IN (SELECT visitor_id FROM seen) AND toDate(occurred_at, 'Europe/Moscow') = '2030-03-12'),
           (SELECT countIf(u = 0) FROM seen)`,
      ],
      traps: [
        {
          sql: swap(["\n  AND user_id NOT IN (SELECT user_id FROM staff)\n  AND visitor_id NOT IN (\n    SELECT visitor_id\n    FROM browsers\n    WHERE agent NOT LIKE 'Mozilla%'\n  )", ""]),
          say: `
            Сто браузеров — это число Киры. В нём девять браузеров наших сотрудников и четыре робота. Уберите людей из staff и тех, кто
            назвал себя не Mozilla.`,
        },
        {
          sql: swap(["\n  AND user_id NOT IN (SELECT user_id FROM staff)", ""]),
          say: "Роботов убрали, а сотрудники «Ключа» остались: их номера лежат в таблице staff.",
        },
        {
          sql: swap(["\n  AND visitor_id NOT IN (\n    SELECT visitor_id\n    FROM browsers\n    WHERE agent NOT LIKE 'Mozilla%'\n  )", ""]),
          say: "Сотрудников убрали, а роботы остались. Робот не входит и не бронирует, его выдаёт столбец agent в таблице browsers.",
        },
        {
          sql: swap(["uniqExactIf(user_id, user_id > 0)", "uniqExact(user_id)"], ["uniqExactIf(company_id, company_id > 0)", "uniqExact(company_id)"]),
          say: `
            Людей и компаний на одну больше, чем нужно. Пока человек не вошёл, в user_id и company_id стоит ноль, и ноль посчитан как
            ещё один человек и ещё одна компания.`,
        },
        {
          sql: swap(["WHERE toDate(", "WHERE name = 'company_page_opened' AND toDate("]),
          say: "Посчитаны только те, кто открыл главную страницу раздела. Кто-то сразу смотрел квартиру или бронировал: берите любые события дня.",
        },
        {
          sql: swap(["'Mozilla%'", "'Mozilla'"]),
          say: `
            Получились одни нули: под условия не подошло ни одно событие. Проверьте день, '2030-03-12', и отбор роботов. LIKE 'Mozilla' ищет точное
            совпадение, и роботами оказались бы все. Знак процента значит «дальше что угодно»: 'Mozilla%'.`,
        },
        {
          sql: swap(["browsers - uniqExactIf(visitor_id, user_id > 0)", "uniqExactIf(visitor_id, visitor_id NOT IN (SELECT visitor_id FROM section_events WHERE user_id > 0))"]),
          say: "В последнем столбце — браузеры, с которых не входили вообще никогда. А вопрос про один день: кто не вошёл 12 марта, тот в нём, даже если вошёл позже.",
        },
        {
          sql: swap(["browsers - uniqExactIf(visitor_id, user_id > 0)", "uniqExactIf(visitor_id, user_id = 0)"]),
          say: `
            В последний столбец попали и те, кто сначала смотрел без входа, а потом вошёл. У такого браузера есть строки обоих видов. Нужны
            браузеры, с которых за день не вошёл никто.`,
        },
        {
          sql: swap(["WHERE toDate(", "WHERE sent_by = 'браузер' AND toDate("]),
          say: "Взяты только события браузера. Входы и часть остального записывает сервер, без них теряются люди: условие на sent_by здесь лишнее.",
        },
        {
          sql: swap(["uniqExactIf(user_id, user_id > 0)", "uniqExact(user_id)"]),
          say: "Людей на одного больше, чем нужно. Пока человек не вошёл, в user_id стоит ноль, и ноль посчитан как ещё один человек.",
        },
        {
          sql: swap([", 'Europe/Moscow'", ""]),
          say: "Это вторник по Гринвичу. Московский день начинается на три часа раньше: добавьте в toDate второй аргумент.",
        },
      ],
    },
    {
      kind: "clickhouse",
      text: `
        Сколько броней первой недели сделал человек, который до этого смотрел квартиры?
        Запрос ниже считает по браузерам. Добавьте третий столбец — счёт по людям.
        Просмотр без входа принадлежит тому, кто с этого браузера входил, раньше или позже. Если на одном браузере входили
        разные люди, такие просмотры ничьи.
        Столбцы: броней, смотрели с того же браузера, смотрел тот же человек.`,
      blank: BY_BROWSER,
      copy: { section_events: "1" },
      variants: [
        {
          what: "на телефоне, с которого смотрели квартиру, войдёт ещё один человек",
          sql: `INSERT INTO section_events SELECT 2000001, '2030-03-20 12:00:00', 'user_logged_in', visitor_id, 777, 1, 0, 0, '', device, 'сервер', 1
                FROM section_events WHERE name = 'apartment_viewed' AND device = 'телефон' AND visitor_id IN (SELECT visitor_id FROM section_events WHERE user_id > 0) ORDER BY visitor_id LIMIT 1;`,
        },
        {
          what: "человек сначала забронирует, а квартиры посмотрит потом",
          sql: `INSERT INTO section_events VALUES (2000002, '2030-03-10 12:00:00', 'company_booking_created', 30999002, 778, 1, 9002, 9000002, '', 'компьютер', 'сервер', 1);
                INSERT INTO section_events VALUES (2000003, '2030-03-10 15:00:00', 'apartment_viewed', 30999002, 778, 1, 0, 0, '', 'компьютер', 'браузер', 1);`,
        },
        {
          what: "человек войдёт на общем компьютере, посмотрит квартиру и забронирует с другого",
          sql: `INSERT INTO section_events VALUES (2000004, '2030-03-10 09:00:00', 'user_logged_in', 30999003, 780, 1, 0, 0, '', 'компьютер', 'сервер', 1);
                INSERT INTO section_events VALUES (2000005, '2030-03-10 10:00:00', 'apartment_viewed', 30999003, 779, 1, 0, 0, '', 'компьютер', 'браузер', 1);
                INSERT INTO section_events VALUES (2000006, '2030-03-10 11:00:00', 'company_booking_created', 30999004, 779, 1, 9003, 9000003, '', 'компьютер', 'сервер', 1);`,
        },
        {
          what: "на общем компьютере посмотрят квартиру без входа, потом войдут двое, и оба забронируют",
          sql: `INSERT INTO section_events VALUES (2000007, '2030-03-10 09:00:00', 'apartment_viewed', 30999006, 0, 0, 0, 0, '', 'компьютер', 'браузер', 1);
                INSERT INTO section_events VALUES (2000008, '2030-03-10 09:30:00', 'user_logged_in', 30999006, 782, 1, 0, 0, '', 'компьютер', 'сервер', 1);
                INSERT INTO section_events VALUES (2000009, '2030-03-10 10:00:00', 'user_logged_in', 30999006, 783, 1, 0, 0, '', 'компьютер', 'сервер', 1);
                INSERT INTO section_events VALUES (2000010, '2030-03-10 11:00:00', 'company_booking_created', 30999006, 783, 1, 9004, 9000004, '', 'компьютер', 'сервер', 1);
                INSERT INTO section_events VALUES (2000011, '2030-03-10 12:00:00', 'company_booking_created', 30999006, 782, 1, 9005, 9000005, '', 'компьютер', 'сервер', 1);`,
        },
      ],
      right: [solved4("SELECT visitor_id, any(user_id) AS owner FROM section_events WHERE user_id > 0 GROUP BY visitor_id HAVING min(user_id) = max(user_id)")],
      wrong: [BY_BROWSER],
      traps: [
        {
          sql: solved4(ONE_OWNER).replace("AND p.first_view < m.occurred_at", ""),
          say: "Посчитаны и те, кто посмотрел квартиру уже после брони. Просмотр должен быть раньше: сравните время, как в соседней строке.",
        },
        {
          sql: solved4(ONE_OWNER, { person: "o.owner" }),
          say: "Если человек смотрел квартиру уже войдя, его номер стоит в самом событии. Хозяина браузера берите, только когда там ноль.",
        },
        {
          sql: solved4(ONE_OWNER).replace("p.first_view > 0 AND p.first_view < m.occurred_at", "(p.first_view > 0 AND p.first_view < m.occurred_at) OR (b.first_view > 0 AND b.first_view < m.occurred_at)"),
          say: "Бронь засчитана, если подошёл человек или браузер. Но с общего компьютера мог смотреть и кто-то другой: в третьем столбце сравнивайте только людей.",
        },
        ...["max(user_id)", "min(user_id)", "any(user_id)", "argMax(user_id, occurred_at)"].map((owner) => ({
          sql: solved4(`SELECT visitor_id, ${owner} AS owner FROM section_events WHERE user_id > 0 GROUP BY visitor_id`),
          say: `
            Есть браузеры, на которых входили разные люди. Их просмотры достались кому-то из вошедших, а кто смотрел на
            самом деле, неизвестно. Оставьте браузеры, у которых один хозяин: HAVING после GROUP BY.`,
        })),
        {
          sql: solved4(ONE_OWNER, { check: "" }),
          say: `
            Получилось, что смотрели все. Если человек не смотрел ничего, LEFT JOIN поставит вместо времени ноль, а ноль — это 1970 год, и он
            раньше любой брони. Проверьте, что время больше нуля, как в соседней строке.`,
        },
        {
          sql: solved4(ONE_OWNER, { person: "e.user_id" }),
          say: "Просмотры без входа остались ничьими. Подставьте вместо нулевого user_id хозяина браузера.",
        },
      ],
    },
  ],
};
