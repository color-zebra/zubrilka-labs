import { swap } from "../probes.mjs";

// Проверяем на копиях: старые брони для этой недели не нужны.
const MARCH = "created_at >= '2030-03-01 00:00:00'";
const BASE = { bookings: MARCH, booking_pages: "1", counter_bookings: "1" };
const newBooking = (id, at, fields = {}) => {
  const { company = 0, status = "confirmed", test = 0, guest = 399999, device = "компьютер" } = fields;
  return `INSERT INTO bookings VALUES (${id}, '${at}', ${guest}, ${company}, '${device}', 5, '2030-03-20', 2, 3000, 6000, '${status}', ${status === "cancelled" ? "'2030-03-06 12:00:00'" : "NULL"}, ${test});`;
};

export default {
  title: "Три распечатки",
  tasks: [
    {
      kind: "clickhouse",
      text: `
        Артём попросил языковую модель посчитать брони обычных гостей за неделю с 4 по 10 марта 2030 года. Её запрос ниже
        выдаёт 15 100, а в распечатке основателя 14 000.
        Почините запрос. Отменённые и тестовые брони в «Ключе» не считают.`,
      blank: `SELECT count() AS bookings
FROM bookings
WHERE company_id = 0
  AND toDate(created_at, 'Europe/Moscow')
    BETWEEN '2030-03-04' AND '2030-03-10';
`,
      copy: { bookings: MARCH },
      variants: [
        {
          what: "появятся ещё одна отменённая бронь, одна тестовая и одна обычная",
          sql: newBooking(9000001, "2030-03-05 12:00:00", { status: "cancelled" }) + newBooking(9000002, "2030-03-05 12:00:00", { test: 1 }) + newBooking(9000003, "2030-03-05 12:00:00"),
        },
      ],
      right: [
        "SELECT countIf(status = 'confirmed' AND NOT is_test) FROM bookings WHERE company_id = 0 AND created_at >= '2030-03-03 21:00:00' AND created_at < '2030-03-10 21:00:00'",
        swap(["status <> 'cancelled'", "cancelled_at IS NULL"]),
      ],
      wrong: ["SELECT 14000"],
      traps: [
        { sql: swap(["\n  AND status <> 'cancelled'\n  AND is_test = 0", ""]), say: "Это по-прежнему 15 100: в счёт попали отменённые и тестовые брони. Посмотрите на столбцы status и is_test." },
        { sql: swap(["\n  AND is_test = 0", ""]), say: "14 040. Отменённых больше нет, а сорок тестовых броней остались. Их помечает столбец is_test." },
        { sql: swap(["\n  AND status <> 'cancelled'", ""]), say: "15 060. Тестовых больше нет, а отменённые остались: у них status = 'cancelled'." },
        { sql: swap(["company_id = 0\n  AND ", ""]), say: "14 046. Лишние 46 — брони компаний. Основатель спрашивал об обычных гостях: верните условие company_id = 0." },
        { sql: swap(["count()", "uniqExact(guest_id)"]), say: "13 995 — это гости, а не брони: пятеро забронировали дважды. Считайте строки." },
        { sql: swap([", 'Europe/Moscow'", ""]), say: "Почти, но это неделя по Гринвичу. Верните в toDate второй аргумент: день начинается в полночь по Москве." },
      ],
    },
    {
      kind: "clickhouse",
      ordered: true,
      text: `
        Сверьте базу и счётчик посещений по дням за ту же неделю, 4–10 марта. Дни московские и у базы, и у счётчика.
        Берите те же брони, что в первом задании: обычные гости, без отменённых и тестовых.
        Столбцы: день, броней в базе, из них увидел счётчик, сколько это процентов, с одним знаком после точки.
        По порядку дней.`,
      copy: BASE,
      variants: [
        {
          what: "кто-то забронирует во вторник в половине первого ночи",
          sql: `${newBooking(9000001, "2030-03-04 21:30:00")} INSERT INTO counter_bookings VALUES (9000001, '2030-03-04 21:30:00');`,
        },
      ],
      right: [
        `SELECT b.day, b.n, c.n, round(100 * c.n / b.n, 1)
         FROM (SELECT toDate(created_at, 'Europe/Moscow') AS day, count() AS n FROM bookings WHERE company_id = 0 AND status <> 'cancelled' AND NOT is_test AND day BETWEEN '2030-03-04' AND '2030-03-10' GROUP BY day) AS b
         JOIN (SELECT toDate(at, 'Europe/Moscow') AS day, count() AS n FROM counter_bookings GROUP BY day) AS c ON c.day = b.day ORDER BY b.day`,
      ],
      wrong: [swap(["\nORDER BY day", ""])],
      traps: [
        {
          sql: swap([", 'Europe/Moscow'", ""]),
          say: `
            Все строки немного другие, хотя за неделю сумма почти та же. Это дни по Гринвичу: ночные брони достались предыдущему дню. Добавьте
            в toDate второй аргумент, 'Europe/Moscow'.`,
        },
        {
          sql: `SELECT b.day AS day, b.n, c.n, round(100 * c.n / b.n, 1)
                FROM (SELECT toDate(created_at, 'Europe/Moscow') AS day, count() AS n FROM bookings WHERE company_id = 0 AND status <> 'cancelled' AND NOT is_test AND day BETWEEN '2030-03-04' AND '2030-03-10' GROUP BY day) AS b
                JOIN (SELECT toDate(at) AS day, count() AS n FROM counter_bookings GROUP BY day) AS c ON c.day = b.day ORDER BY day`,
          say: "У базы дни московские, а у счётчика — по Гринвичу. Сравнивать можно только одинаковые дни: поправьте toDate и у счётчика.",
        },
        {
          sql: swap(["LEFT JOIN", "JOIN"]),
          say: `
            Счётчик увидел всё, сто процентов. JOIN оставил только брони, которым нашлась пара, а пропавшие выбросил. Нужен LEFT JOIN: он
            сохранит все брони базы.`,
        },
        {
          sql: swap(["\n    AND status <> 'cancelled'\n    AND is_test = 0", ""]),
          say: "Броней в базе слишком много: вместе с остальными посчитаны отменённые и тестовые. Возьмите те же условия, что в первом задании.",
        },
        {
          sql: swap(["round(100 * in_counter / in_base, 1)", "round(100 - 100 * in_counter / in_base, 1)"]),
          say: "Последний столбец показывает, сколько процентов счётчик потерял. А нужно, сколько увидел.",
        },
        {
          sql: swap(["round(100 * in_counter / in_base, 1)", "round(in_counter / in_base, 1)"]),
          say: "Последний столбец — доля от единицы. Умножьте на сто до округления, чтобы получить проценты.",
        },
        {
          sql: swap(["countIf(c.booking_id > 0)", "count(c.booking_id)"]),
          say: `
            Счётчик увидел всё, сто процентов. Так выходит, если считать count по столбцу счётчика: у брони без пары там не NULL, а ноль, и
            count его засчитывает. Считайте строки, где номер больше нуля.`,
        },
      ],
    },
    {
      kind: "clickhouse",
      text: `
        Куда делись 3220 броней? Разложите неделю 4–10 марта по устройствам и причинам.
        Брони те же: обычные гости, без отменённых и тестовых.
        В таблице booking_pages: consent = 0 — человек отказался от куки, counter_loaded = 0 — проверочный файл счётчика не
        загрузился, значит, стоит блокировщик. Кто отказался, тому скрипт счётчика не запускали вовсе: такую бронь
        относите к отказам, даже если есть и блокировщик. Согласился, файл загрузился, а в счётчике пусто — закрыл вкладку.
        Столбцы: устройство, броней в базе, увидел счётчик, блокировщик, отказ, закрыл вкладку.`,
      copy: BASE,
      variants: [
        {
          what: "забронирует человек с отказом и блокировщиком сразу",
          sql: `${newBooking(9000001, "2030-03-05 12:00:00", { device: "телефон" })} INSERT INTO booking_pages VALUES (9000001, 0, 0, '');`,
        },
      ],
      right: [
        `WITH seen AS (SELECT booking_id FROM counter_bookings), kinds AS (
           SELECT b.device AS device, multiIf(b.id IN (SELECT booking_id FROM seen), 'да', NOT p.consent, 'отказ', NOT p.counter_loaded, 'блок', 'закрыл') AS why
           FROM bookings AS b JOIN booking_pages AS p ON p.booking_id = b.id
           WHERE b.company_id = 0 AND b.status = 'confirmed' AND NOT b.is_test AND b.created_at >= '2030-03-03 21:00:00' AND b.created_at < '2030-03-10 21:00:00')
         SELECT device, count(), countIf(why = 'да'), countIf(why = 'блок'), countIf(why = 'отказ'), countIf(why = 'закрыл') FROM kinds GROUP BY device`,
      ],
      traps: [
        {
          sql: swap(["countIf(p.consent = 1 AND p.counter_loaded = 0)", "countIf(p.counter_loaded = 0)"]),
          say: `
            Сложите причины: их больше, чем пропавших броней. Человек с отказом и блокировщиком попал в оба столбца. Блокировщиком считайте
            только тех, кто на куки согласился.`,
        },
        {
          sql: swap(["AND c.booking_id = 0)", "AND c.booking_id IS NULL)"]),
          say: "В столбце «закрыл вкладку» одни нули. У брони, которой нет в счётчике, после LEFT JOIN стоит не NULL, а ноль: сравните с нулём.",
        },
        {
          sql: swap(["countIf(p.consent = 1 AND p.counter_loaded = 0)", "countIf(p.counter_loaded = 0)"], ["countIf(p.consent = 0)", "countIf(p.consent = 0 AND p.counter_loaded = 1)"]),
          say: `
            Причины не пересекаются, но поделены не так. Кто отказался от куки, тому скрипт не запускали, и блокировать было нечего: такие брони
            относите к отказам, даже если есть и блокировщик.`,
        },
        {
          sql: swap(["\n    AND c.booking_id = 0)", ")"]),
          say: "В столбце «закрыл вкладку» и те, кого счётчик увидел: они тоже согласились, и файл у них загрузился. Добавьте условие, что в счётчике пусто.",
        },
        {
          sql: swap(["\n  AND b.status <> 'cancelled'", ""]),
          say: "Броней больше 14 000: вместе с остальными посчитаны отменённые. Счётчик их не показывает, и они притворились пропавшими.",
        },
      ],
    },
    {
      kind: "clickhouse",
      text: `
        Сколько броней той же недели привела реклама? Посчитайте одной строкой тремя способами:
        по метке 'vk', как считал «Ключ»; по той же метке, но без разницы между vk и VK; по правилу рекламного кабинета —
        гость нажал на рекламу не раньше чем за 30 дней до брони.
        Метка — столбец utm_source в booking_pages, нажатия — таблица ad_clicks. Брони те же: обычные гости, без отменённых
        и тестовых.
        Столбцы: по метке, по метке в любом регистре, по правилу кабинета.`,
      copy: { ...BASE, ad_clicks: "1" },
      variants: [
        {
          what: "гость нажмёт на рекламу трижды и забронирует, а другой нажмёт уже после брони",
          sql: `${newBooking(9000001, "2030-03-05 12:00:00", { guest: 500001 })} ${newBooking(9000002, "2030-03-05 12:00:00", { guest: 500002 })}
                INSERT INTO ad_clicks VALUES (500001, '2030-03-01 10:00:00', 'март'); INSERT INTO ad_clicks VALUES (500001, '2030-03-02 10:00:00', 'март'); INSERT INTO ad_clicks VALUES (500001, '2030-02-20 10:00:00', 'март');
                INSERT INTO ad_clicks VALUES (500002, '2030-03-06 10:00:00', 'март');`,
        },
        {
          what: "гость нажмёт на рекламу и забронирует дважды",
          sql: `${newBooking(9000003, "2030-03-05 12:00:00", { guest: 500003 })} ${newBooking(9000004, "2030-03-06 12:00:00", { guest: 500003 })}
                INSERT INTO ad_clicks VALUES (500003, '2030-03-01 10:00:00', 'март');`,
        },
      ],
      right: [
        `WITH real AS (SELECT id, guest_id, created_at FROM bookings WHERE company_id = 0 AND status <> 'cancelled' AND is_test = 0 AND toDate(created_at, 'Europe/Moscow') BETWEEN '2030-03-04' AND '2030-03-10'),
           clicked AS (SELECT DISTINCT r.id AS id FROM real AS r JOIN ad_clicks AS a ON a.guest_id = r.guest_id WHERE dateDiff('second', a.at, r.created_at) BETWEEN 0 AND 30 * 86400)
         SELECT countIf(p.utm_source = 'vk'), countIf(p.utm_source IN ('vk', 'VK')), (SELECT count() FROM clicked) FROM real AS r JOIN booking_pages AS p ON p.booking_id = r.id`,
      ],
      traps: [
        {
          sql: swap(["uniqExact(r.id)", "count()"]),
          say: `
            По правилу кабинета вышло слишком много: бронь посчитана за каждое нажатие, а некоторые нажимали дважды и трижды. Нужны разные
            брони.`,
        },
        {
          sql: swap(["uniqExact(r.id)", "uniqExact(r.guest_id)"]),
          say: "По правилу кабинета посчитаны гости, а не брони. Кто забронировал дважды, должен войти дважды.",
        },
        {
          sql: swap(["    JOIN ad_clicks", "    LEFT JOIN ad_clicks"], ["\n      AND a.at >= r.created_at - INTERVAL 30 DAY", ""]),
          say: `
            Третье число огромное: засчитаны и гости, которые на рекламу не нажимали. После LEFT JOIN у них вместо времени ноль, то есть 1970 год,
            и он раньше любой брони. Возьмите JOIN и добавьте срок в тридцать дней.`,
        },
        {
          sql: swap(["INTERVAL 30 DAY", "30"]),
          say: `
            По правилу кабинета не нашлось почти ничего. Частых причин две. Если от времени отнять просто число, это секунды: тридцать дней пишут
            INTERVAL 30 DAY. Или перепутаны знаки: нажатие не позже брони и не раньше чем за тридцать дней до неё.`,
        },
        {
          sql: swap(["a.at <= r.created_at\n      AND a.at >= r.created_at - INTERVAL 30 DAY", "a.at >= r.created_at\n      AND a.at <= r.created_at + INTERVAL 30 DAY"]),
          say: "Срок отсчитан не в ту сторону: засчитаны нажатия в тридцать дней после брони. А нужны тридцать дней до неё.",
        },
        {
          sql: swap(["countIf(utm_source = 'vk')", "countIf(utm_source = 'VK')"]),
          say: "В первом столбце посчитаны метки большими буквами. «Ключ» считал маленькие: 'vk'.",
        },
        {
          sql: swap(["a.at <= r.created_at\n      AND ", ""]),
          say: "Третье число больше кабинетного: в него попали гости, которые нажали на рекламу уже после брони. Нажатие должно быть раньше.",
        },
        {
          sql: swap(["\n      AND a.at >= r.created_at - INTERVAL 30 DAY", ""]),
          say: "Третье число больше кабинетного: засчитаны и очень старые нажатия. Кабинет помнит нажатие тридцать дней.",
        },
        {
          sql: swap(["\n    WHERE a.at <= r.created_at\n      AND a.at >= r.created_at - INTERVAL 30 DAY", ""]),
          say: "Третье число считает всех, кто хоть раз нажимал на рекламу. Кабинет засчитывает нажатие не позже брони и не раньше чем за 30 дней до неё.",
        },
      ],
    },
  ],
};
