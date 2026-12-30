import { swap } from "../probes.mjs";

const FORM = { experiments: "test LIKE 'форма%'" };
const EVENTS = "kind IN ('form', 'booking') AND at >= '2030-03-03 21:00:00'";
const SHOWN = (visitor, version, at, test = "форма, запуск 2") => `INSERT INTO experiments VALUES ('${test}', '${version}', ${visitor}, '${at}', 'показ');`;

export default {
  title: "Тест, который победил",
  tasks: [
    {
      kind: "clickhouse",
      ordered: true,
      text: `
        Одинаковы ли группы? Проверьте оба запуска теста формы: 'форма, запуск 1' и 'форма, запуск 2'.
        При честном делении группа обычно отличается от половины не больше чем на корень из числа всех людей теста.
        Столбцы: запуск, людей со старой формой, людей с новой, корень из общего числа (округлите до целого), на сколько человек группа
        отличается от половины, во сколько раз это больше корня (один знак после точки). По порядку запусков.`,
      copy: FORM,
      variants: [
        {
          what: "двум людям новую форму покажут по два раза",
          sql: [20000001, 20000003].flatMap((id) => [SHOWN(id, "новая", "2030-03-12 12:00:00"), SHOWN(id, "новая", "2030-03-13 12:00:00")]).join(""),
        },
      ],
      right: [
        `WITH g AS (SELECT test, version, count(DISTINCT visitor_id) AS n FROM experiments WHERE test LIKE 'форма%' GROUP BY test, version)
         SELECT test, sumIf(n, version = 'старая') AS a, sumIf(n, version = 'новая') AS b, round(sqrt(sum(n))), abs(a - sum(n) / 2), round(abs(a - sum(n) / 2) / sqrt(sum(n)), 1) FROM g GROUP BY test ORDER BY test`,
      ],
      wrong: [swap(["abs(old - new) / 2 AS away", "abs(old - new) AS away"])],
      traps: [
        {
          sql: swap(["uniqExactIf(visitor_id, version = 'старая')", "countIf(version = 'старая')"], ["uniqExactIf(visitor_id, version = 'новая')", "countIf(version = 'новая')"]),
          say: "Посчитаны показы. Один человек мог открыть форму дважды, а сравнивать надо людей: разные visitor_id.",
        },
        {
          sql: swap(["abs(old - new) / 2 AS away", "abs(old - new) AS away"]),
          say: "Предпоследний столбец — разница между группами. А нужно отличие группы от половины, оно вдвое меньше.",
        },
      ],
    },
    {
      kind: "clickhouse",
      text: `
        Кого не хватает в первом запуске? Найдите людей, которые с 4 по 10 марта открыли форму с телефона, но в
        таблицу experiments, в запуск 'форма, запуск 1', не попали.
        Открытие формы — строка events, где kind = 'form' и device = 'телефон'. Дни московские.
        Какую форму им показали, видно по номеру браузера: нечётный — новую, чётный — старую. Возраст телефона — столбец
        phone в таблице browsers.
        Столбцы: форма, телефон, людей.`,
      copy: { ...FORM, events: EVENTS, browsers: "phone <> ''" },
      variants: [
        {
          what: "ещё один человек откроет старую форму, не дождётся её и откроет снова",
          sql: `INSERT INTO events (at, kind, visitor, device) VALUES ('2030-03-06 12:00:00', 'form', 39000002, 'телефон'), ('2030-03-06 12:05:00', 'form', 39000002, 'телефон');
                INSERT INTO browsers VALUES (39000002, '2030-03-06 12:00:00', 'обычный', 'Mozilla/5.0');`,
        },
        {
          what: "человек не дождётся новой формы в первом запуске, а во втором её увидит",
          sql: `INSERT INTO events (at, kind, visitor, device) VALUES ('2030-03-06 12:00:00', 'form', 39000003, 'телефон');
                INSERT INTO browsers VALUES (39000003, '2030-03-06 12:00:00', 'старый', 'Mozilla/5.0');` + SHOWN(39000003, "новая", "2030-03-12 12:00:00"),
        },
      ],
      right: [
        `SELECT if(e.visitor % 2 = 0, 'старая', 'новая') AS v, b.phone, uniqExact(e.visitor) FROM events AS e JOIN browsers AS b ON b.visitor_id = e.visitor
         LEFT ANTI JOIN (SELECT visitor_id FROM experiments WHERE test = 'форма, запуск 1') AS x ON x.visitor_id = e.visitor
         WHERE e.kind = 'form' AND e.device = 'телефон' AND e.at >= '2030-03-03 21:00:00' AND e.at < '2030-03-10 21:00:00' GROUP BY v, b.phone`,
      ],
      wrong: [swap(["  SELECT DISTINCT visitor\n", "  SELECT visitor\n"])],
      traps: [
        {
          sql: swap(["\n    AND device = 'телефон'", ""]),
          say: "Сюда попали и те, кто открывал форму с компьютера. Тест шёл только на телефонах.",
        },
        {
          sql: "SELECT 'новая' AS version, phone, count() AS people FROM browsers WHERE visitor_id IS NULL GROUP BY version, phone",
          say: "Список пуст. Если пропавших ищете через LEFT JOIN, помните: на пустом месте ClickHouse ставит ноль, а не NULL. Сравнивайте с нулём.",
        },
        {
          sql: swap(["toDate(at, 'Europe/Moscow')", "toDate(at)"]),
          say: "Дни взяты по Гринвичу, и к пропавшим добавились те, кто открыл форму ночью, до запуска или после него. Добавьте 'Europe/Moscow'.",
        },
        {
          sql: swap(["\n  WHERE test = 'форма, запуск 1'", ""]),
          say: "Поиск шёл по всей таблице experiments. Кто пропал из первого запуска, но попал во второй, остался незамеченным: ищите только в первом.",
        },
      ],
    },
    {
      kind: "clickhouse",
      text: `
        Прочтите второй запуск. Какая доля людей забронировала со старой формой и с новой, какая между ними разница и в
        каком интервале она лежит?
        Забронировал — значит, в events есть строка kind = 'booking' с тем же номером браузера в тот же московский день, когда
        человеку впервые показали форму.
        Разброс одной доли p у n людей — 1.96 * sqrt(p * (1 - p) / n). Разброс разницы — корень из суммы квадратов двух
        разбросов. Интервал — разница минус разброс и плюс разброс. Возьмёте 2 вместо 1.96 — тоже подойдёт.
        Одна строка, всё в процентах и пунктах с одним знаком после точки. Столбцы: доля старой, доля новой, разница,
        начало интервала, конец интервала.`,
      copy: { experiments: "test = 'форма, запуск 2'", events: EVENTS },
      variants: [
        {
          what: "сто человек увидят новую форму и забронируют только назавтра",
          sql: `INSERT INTO experiments SELECT 'форма, запуск 2', 'новая', 39000001 + number * 2, '2030-03-15 12:00:00', 'показ' FROM numbers(100);
                INSERT INTO events (at, kind, visitor, device) SELECT '2030-03-16 12:00:00', 'booking', 39000001 + number * 2, 'телефон' FROM numbers(100);`,
        },
        {
          what: "двести человек увидят новую форму и забронируют дважды за день",
          sql: `INSERT INTO experiments SELECT 'форма, запуск 2', 'новая', 39000001 + number * 2, '2030-03-15 12:00:00', 'показ' FROM numbers(200);
                INSERT INTO events (at, kind, visitor, device) SELECT '2030-03-15 12:10:00', 'booking', 39000001 + number * 2, 'телефон' FROM numbers(200);
                INSERT INTO events (at, kind, visitor, device) SELECT '2030-03-15 13:10:00', 'booking', 39000001 + number * 2, 'телефон' FROM numbers(200);`,
        },
        {
          what: "сто человек увидят новую форму, сразу забронируют, а назавтра откроют её снова",
          sql: `INSERT INTO experiments SELECT 'форма, запуск 2', 'новая', 39000001 + number * 2, '2030-03-15 12:00:00', 'показ' FROM numbers(100);
                INSERT INTO experiments SELECT 'форма, запуск 2', 'новая', 39000001 + number * 2, '2030-03-16 12:00:00', 'показ' FROM numbers(100);
                INSERT INTO events (at, kind, visitor, device) SELECT '2030-03-15 12:10:00', 'booking', 39000001 + number * 2, 'телефон' FROM numbers(100);`,
        },
      ],
      right: [
        `WITH s AS (SELECT visitor_id, version, min(at) AS t FROM experiments WHERE test = 'форма, запуск 2' GROUP BY visitor_id, version),
           f AS (SELECT s.version AS version, s.visitor_id AS id, max(e.visitor > 0 AND toDate(e.at, 'Europe/Moscow') = toDate(s.t, 'Europe/Moscow')) AS ok
             FROM s LEFT JOIN (SELECT visitor, at FROM events WHERE kind = 'booking' AND at >= '2030-03-10 21:00:00') AS e ON e.visitor = s.visitor_id GROUP BY version, id)
         SELECT round(100 * avgIf(ok, version = 'старая') AS a, 1), round(100 * avgIf(ok, version = 'новая') AS b, 1), round(b - a, 1),
           round(b - a - 2 * sqrt(a * (100 - a) / countIf(version = 'старая') + b * (100 - b) / countIf(version = 'новая')), 1),
           round(b - a + 2 * sqrt(a * (100 - a) / countIf(version = 'старая') + b * (100 - b) / countIf(version = 'новая')), 1) FROM f`,
        swap(["1.96 * sqrt(", "2 * sqrt("]),
      ],
      traps: [
        {
          sql: swap([" AND b.day = s.day", ""], ["SELECT DISTINCT\n      visitor,\n      toDate(at, 'Europe/Moscow') AS day\n", "SELECT DISTINCT visitor\n"]),
          say: "Доли чуть больше: засчитаны и те, кто забронировал в другой день. Бронь должна быть в тот же день, что и первый показ.",
        },
        {
          sql: swap(["toDate(min(at), 'Europe/Moscow')", "toDate(min(at))"], ["toDate(at, 'Europe/Moscow') AS day\n    FROM events", "toDate(at) AS day\n    FROM events"]),
          say: "Дни посчитаны по Гринвичу: кто открыл форму до трёх ночи и сразу забронировал, мог попасть в разные дни. Добавьте 'Europe/Moscow'.",
        },
        {
          sql: swap(["toDate(min(at), 'Europe/Moscow')", "toDate(max(at), 'Europe/Moscow')"]),
          say: "Взят день последнего показа. Кто забронировал сразу, а назавтра открыл форму снова, пропал. Нужен день первого показа: min(at).",
        },
        {
          sql: swap(["SELECT DISTINCT\n      visitor,", "SELECT\n      visitor,"]),
          say: "Кто забронировал дважды за день, посчитан дважды. Уберите повторы в бронях: DISTINCT.",
        },
        {
          sql: swap(["(new - old),", "(round(new, 2) - round(old, 2)),"], ["(new - old - margin)", "(round(new, 2) - round(old, 2) - margin)"], ["(new - old + margin)", "(round(new, 2) - round(old, 2) + margin)"]),
          say: "Доли округлены раньше времени, и разница посчитана из округлённых. Считайте с точными долями, а round поставьте в самом конце.",
        },
        {
          sql: swap(["1.96 * sqrt(sum(part * (1 - part) / people))", "sum(1.96 * sqrt(part * (1 - part) / people))"]),
          say: "Интервал шире, чем нужно: два разброса просто сложены. Сложите их квадраты и возьмите корень.",
        },
        {
          sql: swap(["1.96 * sqrt(sum(part * (1 - part) / people))", "sqrt(sum(part * (1 - part) / people))"]),
          say: "Интервал заметно уже, чем нужно. Проверьте в формуле разброса две вещи: множитель 1.96 перед корнем и n. У каждой доли своё n — люди её группы.",
        },
        {
          sql: swap(["LEFT JOIN booked", "JOIN booked"]),
          say: `
            Бронируют все сто процентов. Либо вместо LEFT JOIN стоит JOIN, и он выбросил тех, кто не забронировал. Либо пустую пару ищут через
            IS NOT NULL, а в ClickHouse там ноль: проверяйте, что b.visitor больше нуля.`,
        },
        {
          sql: swap(["1.96 * sqrt(sum(part * (1 - part) / people))", "maxIf(1.96 * sqrt(part * (1 - part) / people), version = 'новая')"]),
          say: "Взят разброс только одной группы. Обе доли неточны, поэтому в разброс разницы входят оба.",
        },
      ],
    },
    {
      kind: "clickhouse",
      text: `
        Всем ли стало лучше? Разложите второй запуск по возрасту телефона: он записан в столбце phone таблицы browsers.
        Кого считать, какой день брать и что такое «забронировал» — как в прошлом задании. Начало запроса возьмите из своего 3.sql.
        Столбцы: телефон, форма, людей, процент забронировавших с одним знаком после точки.`,
      copy: { experiments: "test LIKE 'форма%'", events: EVENTS, browsers: "phone <> ''" },
      variants: [
        {
          what: "двести человек со старыми телефонами забронируют дважды за день",
          sql: `INSERT INTO experiments SELECT 'форма, запуск 2', 'новая', 39000001 + number * 2, '2030-03-15 12:00:00', 'показ' FROM numbers(200);
                INSERT INTO browsers SELECT 39000001 + number * 2, '2030-03-15 12:00:00', 'старый', 'Mozilla/5.0' FROM numbers(200);
                INSERT INTO events (at, kind, visitor, device) SELECT '2030-03-15 12:10:00', 'booking', 39000001 + number * 2, 'телефон' FROM numbers(200);
                INSERT INTO events (at, kind, visitor, device) SELECT '2030-03-15 13:10:00', 'booking', 39000001 + number * 2, 'телефон' FROM numbers(200);`,
        },
        {
          what: "сто человек со старыми телефонами забронируют сразу, а назавтра откроют форму снова",
          sql: `INSERT INTO experiments SELECT 'форма, запуск 2', 'новая', 39000001 + number * 2, '2030-03-15 12:00:00', 'показ' FROM numbers(100);
                INSERT INTO experiments SELECT 'форма, запуск 2', 'новая', 39000001 + number * 2, '2030-03-16 12:00:00', 'показ' FROM numbers(100);
                INSERT INTO browsers SELECT 39000001 + number * 2, '2030-03-15 12:00:00', 'старый', 'Mozilla/5.0' FROM numbers(100);
                INSERT INTO events (at, kind, visitor, device) SELECT '2030-03-15 12:10:00', 'booking', 39000001 + number * 2, 'телефон' FROM numbers(100);`,
        },
      ],
      right: [
        `WITH s AS (SELECT visitor_id, version, min(at) AS t FROM experiments WHERE test = 'форма, запуск 2' GROUP BY visitor_id, version)
         SELECT dictionary.phone, s.version, count(), round(100 * countIf((s.visitor_id, toDate(s.t, 'Europe/Moscow')) IN (SELECT visitor, toDate(at, 'Europe/Moscow') FROM events WHERE kind = 'booking')) / count(), 1)
         FROM s JOIN browsers AS dictionary ON dictionary.visitor_id = s.visitor_id GROUP BY dictionary.phone, s.version`,
      ],
      traps: [
        {
          sql: swap(["LEFT JOIN booked", "JOIN booked"]),
          say: `
            Бронируют все сто процентов. Либо вместо LEFT JOIN стоит JOIN, и он выбросил тех, кто не забронировал. Либо пустую пару ищут через
            IS NOT NULL, а в ClickHouse там ноль: проверяйте, что b.visitor больше нуля.`,
        },
        {
          sql: swap([" AND b.day = s.day", ""], ["SELECT DISTINCT\n      visitor,\n      toDate(at, 'Europe/Moscow') AS day\n", "SELECT DISTINCT visitor\n"]),
          say: "Доли чуть больше: засчитаны и те, кто забронировал в другой день. Бронь должна быть в тот же день, что и первый показ.",
        },
        {
          sql: swap(["count() AS people", "countIf(b.visitor > 0) AS people"], ["/ people, 1)", "/ count(), 1)"]),
          say: "Проценты верны, а в столбце с людьми стоят только забронировавшие. Нужны все, кому показали форму.",
        },
        {
          sql: swap(["countIf(b.visitor > 0)", "countIf(b.visitor IS NOT NULL)"]),
          say: "Бронируют все сто процентов: пустую пару после LEFT JOIN вы ищете через IS NOT NULL, а в ClickHouse там ноль. Проверяйте, что b.visitor больше нуля.",
        },
        {
          sql: swap(["toDate(min(at), 'Europe/Moscow')", "toDate(max(at), 'Europe/Moscow')"]),
          say: "Взят день последнего показа. Кто забронировал сразу, а назавтра открыл форму снова, пропал. Нужен день первого показа: min(at).",
        },
        {
          sql: swap(["WHERE test = 'форма, запуск 2'", "WHERE test LIKE 'форма%'"]),
          say: "Людей больше, чем было во втором запуске: попал и первый, сломанный. По нему выводов делать нельзя.",
        },
        {
          sql: swap(["toDate(min(at), 'Europe/Moscow')", "toDate(min(at))"], ["toDate(at, 'Europe/Moscow') AS day\n    FROM events", "toDate(at) AS day\n    FROM events"]),
          say: "Дни посчитаны по Гринвичу: кто открыл форму до трёх ночи и сразу забронировал, мог попасть в разные дни. Добавьте 'Europe/Moscow'.",
        },
        {
          sql: swap(["SELECT DISTINCT\n      visitor,", "SELECT\n      visitor,"]),
          say: "Кто забронировал дважды за день, посчитан дважды. Уберите повторы в бронях: DISTINCT.",
        },
      ],
    },
  ],
};
