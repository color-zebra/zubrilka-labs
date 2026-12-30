import { swap } from "../probes.mjs";

const event = (id, at, name, draft, fields = {}) => {
  const { step = "", device = "телефон", by = "сервер", booking = 0 } = fields;
  return `INSERT INTO section_events VALUES (${id}, '${at}', '${name}', 30999001, 777, 1, ${draft}, ${booking}, '${step}', '${device}', '${by}', 1);`;
};
const STARTED = "company_booking_started";
const SHOWN = "company_booking_step_shown";
const CREATED = "company_booking_created";
/** Черновик 9001: все шаги за две минуты, а бронь — в указанное время. */
const UNTIL = (created, start = "2030-03-20 12:0") =>
  event(2000001, `${start}0:00`, STARTED, 9001)
  + event(2000002, `${start}1:00`, SHOWN, 9001, { step: "residents", by: "браузер" })
  + event(2000003, `${start}2:00`, SHOWN, 9001, { step: "payment", by: "браузер" })
  + event(2000004, created, CREATED, 9001, { booking: 9000001 });

export default {
  title: "96, 58, 40",
  tasks: [
    {
      kind: "clickhouse",
      text: `
        Путь компаний к первой брони. Возьмите компании, которые оставили запрос на сайте.
        Одной строкой: сколько их; сколько из них подписали договор; сколько из подписавших хоть раз бронировали через раздел.
        Отменённая бронь тоже считается: дойти до неё компания смогла.
        Столбцы: запросов, договоров, компаний с бронью.`,
      copy: { companies: "1", bookings: "company_id > 0" },
      variants: [
        {
          what: "ещё одна компания придёт с выставки и сразу забронирует",
          sql: `INSERT INTO companies VALUES (9001, 'С выставки', 'выставка', NULL, '2030-03-20 12:00:00');
                INSERT INTO bookings SELECT 9000001, '2030-03-21 12:00:00', guest_id, 9001, device, apartment_id, check_in, nights, price, amount, status, NULL, 0 FROM bookings WHERE company_id > 0 ORDER BY id LIMIT 1;`,
        },
        {
          what: "компания с сайта подпишет договор и дважды забронирует",
          sql: `INSERT INTO companies VALUES (9002, 'С сайта', 'нашли сами', '2030-03-10 12:00:00', '2030-03-20 12:00:00');
                INSERT INTO bookings SELECT 9000002, '2030-03-21 12:00:00', guest_id, 9002, device, apartment_id, check_in, nights, price, amount, status, NULL, 0 FROM bookings WHERE company_id > 0 ORDER BY id LIMIT 1;
                INSERT INTO bookings SELECT 9000003, '2030-03-22 12:00:00', guest_id, 9002, device, apartment_id, check_in, nights, price, amount, status, NULL, 0 FROM bookings WHERE company_id > 0 ORDER BY id LIMIT 1;`,
        },
      ],
      right: [
        `SELECT uniqExact(c.id), uniqExactIf(c.id, c.signed_at IS NOT NULL), uniqExactIf(c.id, c.signed_at IS NOT NULL AND b.id > 0)
         FROM companies AS c LEFT JOIN bookings AS b ON b.company_id = c.id WHERE c.requested_at IS NOT NULL`,
      ],
      wrong: ["SELECT 96, 58, 40"],
      traps: [
        {
          sql: swap(["count() AS requested", "countIf(requested_at IS NOT NULL) AS requested"], ["\nWHERE requested_at IS NOT NULL", ""]),
          say: `
            Договоров 60. Среди них две компании, с которыми Кира познакомилась на выставке: запроса на сайте они не оставляли. Это другая
            дорога, посчитайте только тех, у кого есть requested_at.`,
        },
        {
          sql: swap(["\nWHERE requested_at IS NOT NULL", ""]),
          say: "Запросов 98: попали и две компании с выставки. У них requested_at пустой, запроса на сайте не было.",
        },
        {
          sql: swap(["(SELECT company_id FROM bookings)", "(SELECT company_id FROM bookings WHERE status <> 'cancelled')"]),
          say: "Компаний с бронью 39. Одна компания свою единственную бронь отменила, но до брони она дошла. Отменённые здесь не выбрасывайте.",
        },
        {
          sql: `SELECT count(), countIf(signed_at IS NOT NULL), (SELECT count() FROM bookings WHERE company_id > 0) FROM companies WHERE requested_at IS NOT NULL`,
          say: "Третье число — все брони раздела. А в пути считаем компании: сколько из них забронировали хотя бы раз.",
        },
        {
          sql: `SELECT count(), countIf(c.signed_at IS NOT NULL), countIf(c.signed_at IS NOT NULL AND b.id > 0)
                FROM companies AS c LEFT JOIN bookings AS b ON b.company_id = c.id WHERE c.requested_at IS NOT NULL`,
          say: `
            Сотни компаний вместо 96: соединение с bookings повторило каждую столько раз, сколько у неё броней. Считайте разные компании,
            uniqExact, или проверяйте бронь через IN.`,
        },
        {
          sql: swap(["(SELECT company_id FROM bookings)", "(SELECT company_id FROM section_events WHERE name = 'company_booking_created')"]),
          say: "Брони взяты из событий, а события раздела пишутся только с 6 марта. Всё, что было раньше, есть лишь в таблице bookings.",
        },
      ],
    },
    {
      kind: "clickhouse",
      ordered: true,
      text: `
        Какая доля компаний подписывает договор? Разложите запросы с сайта по месяцу, в котором их оставили.
        Договор засчитываем, если его подписали не позже чем через 45 дней после запроса. Сегодняшние данные — по 31 марта
        включительно.
        Месяц созрел, если к 31 марта прошло 45 дней с его последнего дня. Долю покажите только у созревших, у остальных — NULL.
        Столбцы: первый день месяца, запросов, договоров за 45 дней, процент (целое число) или NULL. По порядку месяцев.`,
      copy: { companies: "1" },
      variants: [
        {
          what: "декабрьская компания подпишет договор через два месяца",
          sql: "INSERT INTO companies VALUES (9001, 'Долго думали', 'нашли сами', '2029-12-10 12:00:00', '2030-02-20 12:00:00');",
        },
        {
          what: "компания оставит запрос в ночь на 1 февраля",
          sql: "INSERT INTO companies VALUES (9002, 'Ночной запрос', 'нашли сами', '2030-01-31 22:30:00', NULL);",
        },
        {
          what: "декабрьская компания подпишет договор ровно на сорок пятый день",
          sql: "INSERT INTO companies VALUES (9003, 'Успели впритык', 'нашли сами', '2029-12-10 12:00:00', '2030-01-24 12:00:00');",
        },
        {
          what: "после 10 февраля запросов в этом месяце не будет",
          sql: "DELETE FROM companies WHERE requested_at >= '2030-02-10 21:00:00' AND requested_at < '2030-02-28 21:00:00';",
        },
      ],
      right: [
        `SELECT toStartOfMonth(requested_at, 'Europe/Moscow') AS m, count(), countIf(signed_at IS NOT NULL AND dateDiff('day', requested_at, signed_at, 'Europe/Moscow') <= 45) AS s,
           CASE WHEN m < '2030-02-01' THEN round(100 * s / count()) END FROM companies WHERE requested_at IS NOT NULL GROUP BY m ORDER BY m`,
      ],
      // Сорок пятый день ещё входит в срок.
      wrong: [swap(["agreed <= asked + 45", "agreed < asked + 45"])],
      traps: [
        {
          sql: swap(["if(toLastDayOfMonth(month) + 45 <= '2030-03-31',\n    round(100 * signed / requested),\n    NULL)", "round(100 * signed / requested)"]),
          say: `
            У февраля и марта стоят 69 и 27 процентов, и кажется, что дела рухнули. Но у многих из этих компаний 45 дней ещё не прошли: они
            согласуют договор. Вместо доли поставьте этим месяцам NULL.`,
        },
        {
          sql: swap(["toStartOfMonth(asked)", "toStartOfMonth(agreed)"], ["WHERE requested_at IS NOT NULL", "WHERE requested_at IS NOT NULL AND signed_at IS NOT NULL"]),
          say: "Месяц взят по договору, и все компании в нём, конечно, подписали. Раскладывать надо по месяцу запроса.",
        },
        {
          sql: swap(["\n    NULL)", "\n    0)"]),
          say: "Вместо NULL стоит ноль. Его прочтут как «никто не подписал», а мы этого ещё не знаем.",
        },
        {
          sql: swap(["\n  WHERE requested_at IS NOT NULL", ""]),
          say: "Появилась лишняя строка: две компании с выставки запроса на сайте не оставляли, и месяца у них нет. Отберите тех, у кого есть requested_at.",
        },
        {
          sql: swap(["countIf(agreed <= asked + 45)", "count(agreed)"]),
          say: "Засчитаны все договоры, сколько бы их ни согласовывали. А срок одинаковый для всех: 45 дней после запроса.",
        },
        {
          sql: swap(["toDate(requested_at, 'Europe/Moscow')", "toDate(requested_at)"], ["toDate(signed_at, 'Europe/Moscow')", "toDate(signed_at)"]),
          say: "Месяц взят по Гринвичу: ночной запрос 1 февраля попал в январь. Добавьте 'Europe/Moscow'.",
        },
        {
          sql: swap(["toLastDayOfMonth(month) + 45", "month + 45"]),
          say: `
            Февраль показан созревшим. Но компания, которая пришла 28 февраля, ждала к 31 марта только месяц. Отсчитывайте 45 дней от
            последнего дня месяца, toLastDayOfMonth, а не от первого и не от последнего запроса.`,
        },
      ],
    },
    {
      kind: "clickhouse",
      text: `
        На каком шаге бросают бронь и с какого устройства? Возьмите все события раздела, они пишутся с 6 марта.
        Считаем черновики, draft_id: у каждой начатой брони он свой. Человек может вернуться на шаг назад, тогда событие о показе
        шага придёт дважды.
        Начало — событие company_booking_started. Показ шага — company_booking_step_shown, какой шаг — в столбце step:
        residents — жильцы, payment — оплата. Готовая бронь — company_booking_created.
        Столбцы: устройство, начали, увидели шаг «жильцы», увидели шаг «оплата», создали бронь.`,
      copy: { section_events: "1" },
      variants: [
        {
          what: "на телефоне начнут ещё один черновик и дважды посмотрят на жильцов",
          sql: event(2000001, "2030-03-30 12:00:00", STARTED, 9001)
            + event(2000002, "2030-03-30 12:01:00", SHOWN, 9001, { step: "residents", by: "браузер" })
            + event(2000003, "2030-03-30 12:02:00", SHOWN, 9001, { step: "residents", by: "браузер" }),
        },
        {
          what: "бронь создадут, а согласовать её компания ещё не успеет",
          sql: event(2000004, "2030-03-30 12:00:00", STARTED, 9002) + event(2000005, "2030-03-30 12:04:00", CREATED, 9002, { booking: 9000002 }),
        },
      ],
      right: [
        `SELECT device, countIf(s), countIf(r), countIf(p), countIf(c) FROM (
           SELECT draft_id, any(device) AS device, max(name = '${STARTED}') AS s, max(step = 'residents') AS r, max(step = 'payment') AS p, max(name = '${CREATED}') AS c
           FROM section_events WHERE draft_id > 0 GROUP BY draft_id) GROUP BY device`,
        swap(["name = 'company_booking_created'", "name = 'company_booking_created' AND sent_by = 'сервер'"]),
      ],
      traps: [
        {
          sql: `SELECT device, countIf(name = '${STARTED}'), countIf(step = 'residents'), countIf(step = 'payment'), countIf(name = '${CREATED}')
                FROM section_events WHERE draft_id > 0 GROUP BY device`,
          say: `
            Посчитаны события, а не черновики. Шаг показывают дважды, если человек вернулся назад, а о брони первой недели писали и браузер, и
            сервер. Считайте разные draft_id.`,
        },
        {
          sql: `SELECT device, uniqExactIf(user_id, name = '${STARTED}'), uniqExactIf(user_id, step = 'residents'), uniqExactIf(user_id, step = 'payment'), uniqExactIf(user_id, name = '${CREATED}')
                FROM section_events WHERE draft_id > 0 GROUP BY device`,
          say: "Посчитаны люди. Один человек начинал несколько броней: какую-то закончил, какую-то бросил. Считайте черновики, draft_id.",
        },
        {
          sql: swap(["uniqExactIf(draft_id, name = 'company_booking_created')", "countIf(name = 'company_booking_created')"]),
          say: `
            Последний столбец считает события, а не брони. В первую неделю о каждой готовой брони писали и браузер, и сервер, поэтому их больше.
            Считайте разные draft_id.`,
        },
        {
          sql: swap(["name = 'company_booking_created'", "name = 'company_booking_approved'"]),
          say: "Взято событие о согласовании, company_booking_approved. Бронь уже создана, когда её отправляют на согласование: нужно company_booking_created.",
        },
        {
          sql: swap(["name = 'company_booking_created'", "name = 'company_booking_created' AND sent_by = 'браузер'"]),
          say: "Готовых броней слишком мало. Браузер писал о них только первую неделю, а сервер — за весь месяц.",
        },
      ],
    },
    {
      kind: "clickhouse",
      ordered: true,
      text: `
        До какого шага доходит черновик за сутки? Четыре шага по порядку: начали, увидели «жильцов», увидели «оплату»,
        создали бронь. Берите windowFunnel с окном в сутки, отсчёт — от начала черновика.
        Столбцы: номер последнего шага, до которого дошли за сутки; сколько таких черновиков; в скольких из них бронь
        всё-таки создана, пусть и позже. По порядку шагов.`,
      copy: { section_events: "1" },
      variants: [
        {
          what: "один черновик бросят на оплате, а через трое суток закончат",
          sql: UNTIL("2030-03-23 12:00:00"),
        },
        {
          what: "бронь создадут через пять часов после начала",
          sql: UNTIL("2030-03-20 17:00:00"),
        },
        {
          what: "бронь создадут через сутки и десять минут после начала",
          sql: UNTIL("2030-03-21 12:10:00"),
        },
        {
          what: "бронь начнут в половине двенадцатого ночи, а закончат в десять минут первого",
          sql: UNTIL("2030-03-20 21:10:00", "2030-03-20 20:3"),
        },
      ],
      right: [
        swap(["max(name = 'company_booking_created') AS created", "countIf(name = 'company_booking_created') AS created"], ["countIf(created)", "countIf(created > 0)"]),
        `WITH t AS (SELECT draft_id, minIf(occurred_at, name = '${STARTED}') AS s, minIf(occurred_at, step = 'residents') AS r, minIf(occurred_at, step = 'payment') AS p, minIf(occurred_at, name = '${CREATED}') AS c
           FROM section_events WHERE draft_id > 0 GROUP BY draft_id)
         SELECT multiIf(c > 0 AND c <= s + 86400, 4, p > 0 AND p <= s + 86400, 3, r > 0 AND r <= s + 86400, 2, 1) AS reached, count(), countIf(c > 0) FROM t GROUP BY reached ORDER BY reached`,
      ],
      wrong: [
        swap(["\nORDER BY reached", ""], ["GROUP BY reached", "GROUP BY reached ORDER BY reached DESC"]),
        swap(["windowFunnel(86400)", "windowFunnel(100000)"]),
      ],
      traps: [
        {
          sql: swap(["windowFunnel(86400)", "windowFunnel(24)"]),
          say: "Все черновики остались на первом шаге. Окно windowFunnel задают в секундах, а не в сутках и не в часах. В сутках 86 400 секунд.",
        },
        {
          sql: swap(["windowFunnel(86400)", "windowFunnel(3600)"]),
          say: "Окно короче суток: бронь, которую закончили через пять часов, в него не попала. В сутках 86 400 секунд.",
        },
        {
          sql: `WITH t AS (SELECT draft_id, toDate(minIf(occurred_at, name = '${STARTED}'), 'Europe/Moscow') AS s, minIf(occurred_at, step = 'residents') AS r, minIf(occurred_at, step = 'payment') AS p, minIf(occurred_at, name = '${CREATED}') AS c
                  FROM section_events WHERE draft_id > 0 GROUP BY draft_id)
                SELECT multiIf(toDate(c, 'Europe/Moscow') = s, 4, toDate(p, 'Europe/Moscow') = s, 3, toDate(r, 'Europe/Moscow') = s, 2, 1) AS reached, count(), countIf(c > 0) FROM t GROUP BY reached ORDER BY reached`,
          say: "Засчитан тот же календарный день, а не сутки. Начали незадолго до полуночи, закончили сразу после — прошло меньше часа, а день уже другой.",
        },
        {
          sql: swap(["windowFunnel(86400)", "windowFunnel(864000)"]),
          say: "Окно длиннее суток: в него попали и брони, которые закончили через день или два. В сутках 86 400 секунд.",
        },
        {
          sql: swap(["name = 'company_booking_started',", "step = 'apartment',"]),
          say: "Первым шагом взят показ страницы с квартирой. А отсчёт — от начала черновика: name = 'company_booking_started'.",
        },
        {
          sql: swap(["max(name = 'company_booking_created') AS created", "max(name = 'company_booking_created') AS made"], ["countIf(created)", "countIf(reached = 4)"]),
          say: `
            Последний столбец повторяет четвёртый шаг. А вопрос в нём другой: есть ли у черновика событие company_booking_created вообще, хоть
            через неделю.`,
        },
      ],
    },
  ],
};
