import { swap } from "../probes.mjs";

/** Четыреста новых людей: впервые пришли в этот час, увидели подборку и нажали. */
const NIGHT = (at) => `INSERT INTO experiments SELECT 'подборка', 'с подборкой', 39200001 + number * 2, '${at}', 'показ' FROM numbers(400);
  INSERT INTO experiments SELECT 'подборка', 'с подборкой', 39200001 + number * 2, '${at}', 'нажатие' FROM numbers(400);
  INSERT INTO browsers SELECT 39200001 + number * 2, '${at}', '', 'Mozilla/5.0' FROM numbers(400);`;

// Отчёт с ошибкой, который чинят в четвёртом задании: нажавшие против остальных.
const REPORT = `WITH
  shown AS (
    SELECT
      visitor_id,
      if(max(kind = 'нажатие'), 'нажал', 'нет') AS clicked,
      toDate(min(at), 'Europe/Moscow') AS day
    FROM experiments
    WHERE test = 'подборка'
      AND version = 'с подборкой'
    GROUP BY visitor_id
  ),
  booked AS (
    SELECT
      visitor,
      max(toDate(at, 'Europe/Moscow')) AS day
    FROM events
    WHERE kind = 'booking'
      AND toDate(at, 'Europe/Moscow')
        BETWEEN '2030-02-25' AND '2030-03-17'
    GROUP BY visitor
  ),
  parts AS (
    SELECT
      s.clicked AS clicked,
      count() AS people,
      countIf(b.visitor > 0 AND b.day >= s.day) / people
        AS part
    FROM shown AS s
    LEFT JOIN booked AS b ON b.visitor = s.visitor_id
    GROUP BY s.clicked
  ),
  result AS (
    SELECT
      maxIf(part, clicked = 'нет') AS before,
      maxIf(part, clicked = 'нажал') AS after,
      1.96 * sqrt(sum(part * (1 - part) / people))
        AS margin
    FROM parts
  )
SELECT
  round(100 * before, 1) AS was,
  round(100 * after, 1) AS now,
  round(100 * (after - before), 1) AS plus,
  round(100 * (after - before - margin), 1) AS low,
  round(100 * (after - before + margin), 1) AS high
FROM result;
`;

export default {
  title: "Когда тест обманывает",
  tasks: [
    {
      kind: "clickhouse",
      text: `
        Сколько побед находят там, где побеждать некому? В таблице aa_days тысяча пробных тестов. В каждом обеим группам
        показывали одну и ту же форму, 14 дней. Строка — один день одной группы: сколько людей пришло и сколько из них забронировали.
        Отчёт за день показывает накопленное: всех людей и все брони с первого дня по этот. Победа — разница накопленных долей
        больше её разброса. Разброс — как в прошлом уроке, с множителем ровно 1.96: двойка здесь даст другие числа.
        Группы в столбце version названы русскими буквами: 'А' и 'Б'.
        Столбцы: сколько тестов показали победу в последний, 14-й день; сколько — хотя бы в один из четырнадцати дней.`,
      copy: { aa_days: "1" },
      variants: [
        {
          what: "добавится тест, где группа Б победила в первый день, а потом разница пропала",
          sql: `INSERT INTO aa_days SELECT 1001, number + 1, 'А', 390, 200 FROM numbers(14);
                INSERT INTO aa_days SELECT 1001, number + 1, 'Б', 390, if(number = 0, 260, 200) FROM numbers(14);`,
        },
        {
          what: "добавится тест, где в первый день пришло всего по десять человек",
          sql: `INSERT INTO aa_days SELECT 1001, number + 1, 'А', if(number = 0, 10, 1000), if(number = 0, 0, 500) FROM numbers(14);
                INSERT INTO aa_days SELECT 1001, number + 1, 'Б', if(number = 0, 10, 1000), if(number = 0, 10, 500) FROM numbers(14);`,
        },
      ],
      right: [
        `WITH c AS (SELECT x.test AS test, x.day AS day, x.version AS v, sum(y.people) AS n, sum(y.booked) / n AS p FROM aa_days AS x JOIN aa_days AS y ON y.test = x.test AND y.version = x.version WHERE y.day <= x.day GROUP BY test, day, v),
           z AS (SELECT a.test AS test, a.day AS day, abs(a.p - b.p) > 1.96 * sqrt(a.p * (1 - a.p) / a.n + b.p * (1 - b.p) / b.n) AS win FROM (SELECT * FROM c WHERE v = 'А') AS a JOIN (SELECT * FROM c WHERE v = 'Б') AS b ON b.test = a.test AND b.day = a.day)
         SELECT countIf(day = 14 AND win), uniqExactIf(test, win) FROM z`,
      ],
      traps: [
        {
          sql: swap(["sum(people) OVER days AS n", "people AS n"], ["sum(booked) OVER days / n AS part", "booked / n AS part"], ["\n    WINDOW days AS (\n      PARTITION BY test, version ORDER BY day)", ""]),
          say: `
            Каждый день посчитан отдельно. А отчёт показывает накопленное: на третий день в нём люди за все три дня. Сложите людей и брони
            с первого дня по текущий.`,
        },
        {
          sql: swap(["uniqExactIf(test, difference > margin)", "countIf(difference > margin)"]),
          say: "Второе число считает дни с победой, а не тесты. Один тест мог «победить» пять дней подряд: посчитайте разные test.",
        },
        {
          sql: swap(["max(part) - min(part) AS difference", "maxIf(part, version = 'Б') - maxIf(part, version = 'А') AS difference"]),
          say: "Посчитаны победы только одной группы. Группы одинаковые, обмануть может любая: возьмите разницу без знака, abs.",
        },
        {
          sql: swap(["max(part) - min(part) AS difference", "maxIf(part, version = 'B') - maxIf(part, version = 'A') AS difference"]),
          say: `
            Побед нет совсем. Проверьте три места. У каждой группы должен быть свой счёт: PARTITION BY test, version. Буквы групп в таблице
            русские, 'А' и 'Б'. А доли и разброс должны быть в одних единицах: либо всё в долях, либо всё в процентах.`,
        },
        {
          sql: swap(["1.96 * sqrt(", "sqrt("]),
          say: "Побед слишком много: в формуле разброса потерялся множитель 1.96 перед корнем.",
        },
        {
          sql: swap(["sqrt(sum(part * (1 - part) / n))", "sqrt(max(part * (1 - part) / n))"]),
          say: "Взят разброс только одной группы. Обе доли неточны, поэтому в разброс разницы входят оба: сложите их квадраты и возьмите корень.",
        },
        {
          sql: swap(["sum(booked) OVER days / n AS part", "avg(booked / people) OVER days AS part"]),
          say: "Взято среднее из дневных долей. Но в разные дни приходит разное число людей. Сложите отдельно брони, отдельно людей и поделите суммы.",
        },
        {
          sql: swap(["1.96 *", "2 *"]),
          say: "Взят множитель 2. В прошлом уроке он годился, а здесь разница заметна: возьмите 1.96.",
        },
      ],
    },
    {
      kind: "clickhouse",
      text: `
        А если открывать отчёт реже? Те же тысяча тестов и тот же накопленный счёт: начало запроса возьмите из своего 1.sql.
        Сколько тестов показали победу хотя бы при одном взгляде? Посчитайте для четырёх расписаний: смотрим один раз, в 14-й день;
        два раза, в 7-й и 14-й; семь раз, в каждый чётный день; каждый день, четырнадцать раз.
        Одна строка, четыре числа, в этом порядке.`,
      copy: { aa_days: "1" },
      variants: [
        {
          what: "добавится тест, где группа Б победила только в первый день",
          sql: `INSERT INTO aa_days SELECT 1001, number + 1, 'А', 390, 200 FROM numbers(14);
                INSERT INTO aa_days SELECT 1001, number + 1, 'Б', 390, if(number = 0, 260, 200) FROM numbers(14);`,
        },
      ],
      right: [
        swap(["day % 7 = 0", "day IN (7, 14)"], ["day % 2 = 0", "day IN (2, 4, 6, 8, 10, 12, 14)"]),
      ],
      traps: [
        {
          sql: swap(["day % 7 = 0", "day = 7"]),
          say: "Второе расписание — два взгляда, а у вас посчитан один, в 7-й день. Победа в 14-й день тоже считается.",
        },
        {
          sql: swap(["day % 2 = 0", "day % 2 = 1"]),
          say: "Для семи взглядов взяты нечётные дни. По условию смотрим в чётные: второй, четвёртый и так до четырнадцатого.",
        },
        {
          sql: swap(["day % 7 = 0", "day IN (1, 14)"]),
          say: "Для двух взглядов взяты 1-й и 14-й день. По условию это 7-й и 14-й.",
        },
        {
          sql: swap([`uniqExactIf(test,\n    difference > margin AND day % 7 = 0)`, `countIf(difference > margin AND day % 7 = 0)`], [`uniqExactIf(test,\n    difference > margin AND day % 2 = 0)`, `countIf(difference > margin AND day % 2 = 0)`], ["uniqExactIf(test, difference > margin)", "countIf(difference > margin)"]),
          say: "Посчитаны победные дни, а не тесты. Тест, который «победил» и в 7-й, и в 14-й день, вошёл дважды: считайте разные test.",
        },
        {
          sql: swap(["uniqExactIf(test,\n    difference > margin AND day % 7 = 0)", "uniqExactIf(test,\n    difference > margin AND day <= 2)"], ["day % 2 = 0", "day <= 7"]),
          say: "Взяты первые два и первые семь дней. А взгляды разложены по всему тесту: 7-й и 14-й день; каждый чётный.",
        },
      ],
    },
    {
      kind: "clickhouse",
      ordered: true,
      text: `
        Кто нажимал на подборку «Вам понравится»? Тест 'подборка' шёл три недели, с 25 февраля по 17 марта. Возьмите тех, кому её
        показывали: version = 'с подборкой'. Доля — от тех, кто видел подборку в эту неделю.
        Для каждой недели посчитайте, какая доля людей нажала хотя бы раз, отдельно для двух групп: бывали на сайте до
        25 февраля и пришли впервые 25 февраля или позже. Первый визит — столбец first_seen в таблице browsers.
        Дни московские.
        Столбцы: номер недели, процент нажавших среди бывавших раньше, среди новых. Проценты целые. По порядку недель.`,
      copy: { experiments: "test = 'подборка'", browsers: "1" },
      variants: [
        {
          what: "в первую неделю придут триста новых людей и нажмут по два раза",
          sql: `INSERT INTO experiments SELECT 'подборка', 'с подборкой', 39000001 + number * 2, '2030-02-26 12:00:00', 'показ' FROM numbers(300);
                INSERT INTO experiments SELECT 'подборка', 'с подборкой', 39000001 + number * 2, '2030-02-26 12:01:00', 'нажатие' FROM numbers(300);
                INSERT INTO experiments SELECT 'подборка', 'с подборкой', 39000001 + number * 2, '2030-02-26 12:02:00', 'нажатие' FROM numbers(300);
                INSERT INTO browsers SELECT 39000001 + number * 2, '2030-02-26 12:00:00', '', 'Mozilla/5.0' FROM numbers(300);`,
        },
        {
          what: "четыреста человек впервые придут в первую неделю, а нажмут во вторую",
          sql: `INSERT INTO experiments SELECT 'подборка', 'с подборкой', 39100001 + number * 2, '2030-03-05 12:00:00', 'показ' FROM numbers(400);
                INSERT INTO experiments SELECT 'подборка', 'с подборкой', 39100001 + number * 2, '2030-03-05 12:01:00', 'нажатие' FROM numbers(400);
                INSERT INTO browsers SELECT 39100001 + number * 2, '2030-02-26 12:00:00', '', 'Mozilla/5.0' FROM numbers(400);`,
        },
        {
          what: "четыреста человек впервые придут в ночь на 25 февраля и сразу нажмут",
          sql: NIGHT("2030-02-24 22:00:00"),
        },
        {
          what: "четыреста человек впервые придут и нажмут в ночь на 4 марта",
          sql: NIGHT("2030-03-03 22:00:00"),
        },
      ],
      right: [
        `SELECT intDiv(dateDiff('day', toDate('2030-02-25'), toDate(x.at, 'Europe/Moscow')), 7) + 1 AS w,
           round(100 * uniqExactIf(x.visitor_id, x.kind = 'нажатие' AND b.first_seen < '2030-02-24 21:00:00') / uniqExactIf(x.visitor_id, b.first_seen < '2030-02-24 21:00:00')),
           round(100 * uniqExactIf(x.visitor_id, x.kind = 'нажатие' AND b.first_seen >= '2030-02-24 21:00:00') / uniqExactIf(x.visitor_id, b.first_seen >= '2030-02-24 21:00:00'))
         FROM experiments AS x JOIN browsers AS b ON b.visitor_id = x.visitor_id WHERE x.version = 'с подборкой' GROUP BY w ORDER BY w`,
      ],
      // «Новый» решён по неделе, а не по началу теста: на нынешних данных числа те же.
      wrong: [
        `WITH weeks AS (SELECT visitor_id, 1 + intDiv(toDate(at, 'Europe/Moscow') - toDate('2030-02-25'), 7) AS week, max(kind = 'нажатие') AS clicked, toDate('2030-02-25') + (week - 1) * 7 AS monday
                  FROM experiments WHERE test = 'подборка' AND version = 'с подборкой' GROUP BY visitor_id, week)
                SELECT w.week, round(100 * avgIf(w.clicked, toDate(b.first_seen, 'Europe/Moscow') < w.monday)), round(100 * avgIf(w.clicked, toDate(b.first_seen, 'Europe/Moscow') >= w.monday))
                FROM weeks AS w JOIN browsers AS b ON b.visitor_id = w.visitor_id GROUP BY w.week ORDER BY w.week`,
      ],
      traps: [
        {
          sql: swap(...["<", ">="].map((sign) => [
            `avgIf(w.clicked,\n    toDate(b.first_seen, 'Europe/Moscow') ${sign} '2030-02-25')`,
            `countIf(w.clicked AND toDate(b.first_seen, 'Europe/Moscow') ${sign} '2030-02-25') / (SELECT uniqExact(e.visitor_id) FROM experiments AS e JOIN browsers AS b ON b.visitor_id = e.visitor_id
                WHERE e.version = 'с подборкой' AND toDate(b.first_seen, 'Europe/Moscow') ${sign} '2030-02-25')`,
          ])),
          say: "Нажавшие за неделю поделены на всех, кто видел подборку за три недели. Делите на тех, кто видел её в эту же неделю.",
        },
        {
          sql: swap(["avgIf(w.clicked,\n    toDate(b.first_seen, 'Europe/Moscow') < '2030-02-25')", "countIf(w.clicked AND\n    toDate(b.first_seen, 'Europe/Moscow') < '2030-02-25') / count()"], ["avgIf(w.clicked,\n    toDate(b.first_seen, 'Europe/Moscow') >= '2030-02-25')", "countIf(w.clicked AND\n    toDate(b.first_seen, 'Europe/Moscow') >= '2030-02-25') / count()"]),
          say: "Нажавшие поделены на всех людей недели. Делите каждую группу на неё саму: бывавших — на бывавших, новых — на новых.",
        },
        {
          sql: `SELECT 1 + intDiv(toDate(x.at, 'Europe/Moscow') - toDate('2030-02-25'), 7) AS w,
                  round(100 * countIf(x.kind = 'нажатие' AND b.first_seen < '2030-02-24 21:00:00') / countIf(x.kind = 'показ' AND b.first_seen < '2030-02-24 21:00:00')),
                  round(100 * countIf(x.kind = 'нажатие' AND b.first_seen >= '2030-02-24 21:00:00') / countIf(x.kind = 'показ' AND b.first_seen >= '2030-02-24 21:00:00'))
                FROM experiments AS x JOIN browsers AS b ON b.visitor_id = x.visitor_id WHERE x.version = 'с подборкой' GROUP BY w ORDER BY w`,
          say: "Нажатия поделены на показы, а нужны люди: кто-то нажал дважды за неделю. Считайте разных людей, у каждого «нажал» или «нет».",
        },
        {
          sql: swap(["round(100 * avgIf(w.clicked,\n    toDate(b.first_seen, 'Europe/Moscow') < ", "floor(100 * avgIf(w.clicked,\n    toDate(b.first_seen, 'Europe/Moscow') < "], ["round(100 * avgIf(w.clicked,\n    toDate(b.first_seen, 'Europe/Moscow') >= ", "floor(100 * avgIf(w.clicked,\n    toDate(b.first_seen, 'Europe/Moscow') >= "]),
          say: "Дробная часть отброшена. Процент нужно округлить: round, а не floor.",
        },
        {
          sql: swap(["toDate(b.first_seen, 'Europe/Moscow') < ", "toDate(b.first_seen) < "], ["toDate(b.first_seen, 'Europe/Moscow') >= ", "toDate(b.first_seen) >= "]),
          say: "День первого визита взят по Гринвичу: кто впервые пришёл в ночь на 25 февраля, попал к бывавшим. Добавьте 'Europe/Moscow'.",
        },
        {
          sql: swap(["toDate(at, 'Europe/Moscow')", "toDate(at)"]),
          say: "Дни показов взяты по Гринвичу: ночь на 4 марта попала в прошлую неделю. Добавьте 'Europe/Moscow'.",
        },
      ],
    },
    {
      kind: "clickhouse",
      text: `
        Прибавила ли подборка броней? Запрос в заготовке делит людей, которым её показывали, на нажавших и остальных. У нажавших
        доля броней выше: 7 % против 5,3, и весь интервал разницы выше нуля. Из этого уже сделали вывод: «подборка приводит брони».
        Почините запрос: сравните две группы, которые разделил тест, а не сами люди.
        Забронировал — значит, есть бронь с дня первого показа по 17 марта. Это в заготовке посчитано верно, интервал тоже.
        Одна строка, всё в процентах и пунктах с одним знаком после точки. Столбцы: доля без подборки, доля с подборкой, разница,
        начало интервала, конец интервала.`,
      blank: REPORT,
      copy: { experiments: "test = 'подборка'", events: "kind = 'booking' AND at >= '2030-02-24 21:00:00'" },
      variants: [
        {
          what: "триста человек сначала забронируют, а подборку впервые увидят назавтра",
          sql: `INSERT INTO experiments SELECT 'подборка', 'с подборкой', 39000001 + number * 2, '2030-03-06 12:00:00', 'показ' FROM numbers(300);
                INSERT INTO events (at, kind, visitor, device) SELECT '2030-03-05 12:00:00', 'booking', 39000001 + number * 2, 'телефон' FROM numbers(300);`,
        },
        {
          what: "триста человек забронируют и до первого показа, и через два дня после него",
          sql: `INSERT INTO experiments SELECT 'подборка', 'с подборкой', 39000001 + number * 2, '2030-03-06 12:00:00', 'показ' FROM numbers(300);
                INSERT INTO events (at, kind, visitor, device) SELECT '2030-03-05 12:00:00', 'booking', 39000001 + number * 2, 'телефон' FROM numbers(300);
                INSERT INTO events (at, kind, visitor, device) SELECT '2030-03-08 12:00:00', 'booking', 39000001 + number * 2, 'телефон' FROM numbers(300);`,
        },
        {
          what: "двести человек забронируют вечером 5 марта, ещё сто накануне, а подборку впервые увидят той же ночью, уже 6-го",
          sql: `INSERT INTO experiments SELECT 'подборка', 'с подборкой', 39000001 + number * 2, '2030-03-05 21:30:00', 'показ' FROM numbers(300);
                INSERT INTO events (at, kind, visitor, device) SELECT if(number < 200, '2030-03-05 20:30:00', '2030-03-04 12:00:00'), 'booking', 39000001 + number * 2, 'телефон' FROM numbers(300);`,
        },
      ],
      right: [
        `WITH s AS (SELECT visitor_id, version, min(at) AS t FROM experiments WHERE test = 'подборка' GROUP BY visitor_id, version),
           f AS (SELECT s.version AS v, s.visitor_id AS id, max(toDate(e.at, 'Europe/Moscow') >= toDate(s.t, 'Europe/Moscow') AND e.visitor > 0) AS ok
             FROM s LEFT JOIN (SELECT visitor, at FROM events WHERE kind = 'booking' AND at >= '2030-02-24 21:00:00' AND at < '2030-03-17 21:00:00') AS e ON e.visitor = s.visitor_id GROUP BY v, id)
         SELECT round(100 * avgIf(ok, v = 'без подборки') AS a, 1), round(100 * avgIf(ok, v = 'с подборкой') AS b, 1), round(b - a, 1),
           round(b - a - 1.96 * sqrt(a * (100 - a) / countIf(v = 'без подборки') + b * (100 - b) / countIf(v = 'с подборкой')), 1),
           round(b - a + 1.96 * sqrt(a * (100 - a) / countIf(v = 'без подборки') + b * (100 - b) / countIf(v = 'с подборкой')), 1) FROM f`,
      ],
      traps: [
        {
          sql: REPORT,
          say: `
            Это числа из заготовки: нажавшие против остальных. Нажимает тот, кто уже выбирает город, он и без подборки бронировал бы чаще.
            Сравните всех, кому подборку показывали, со всеми, кому нет.`,
        },
        {
          sql: REPORT.replace("\n      AND version = 'с подборкой'", ""),
          say: "Людей по-прежнему делит нажатие. Вместо всего выражения с if возьмите столбец version из таблицы и добавьте его в GROUP BY.",
        },
        {
          sql: swap(["WHERE test = 'подборка'", "WHERE test = 'подборка' AND (version = 'без подборки' OR visitor_id IN (SELECT visitor_id FROM experiments WHERE kind = 'нажатие'))"]),
          say: `
            Одна группа — все, кому подборку не показывали, а другая — только нажавшие. Они выбрали себя сами, поэтому группы не равны.
            Возьмите всех, кому подборку показывали.`,
        },
        {
          sql: swap([" AND b.day >= s.day", ""]),
          say: "Засчитаны и брони, сделанные до первого показа. Подборка на них повлиять не могла.",
        },
        {
          sql: swap(["WHERE test = 'подборка'", "WHERE test = 'подборка'\n      AND version = 'с подборкой'"]),
          say: "Первая доля вышла нулевой: группы «без подборки» в запросе нет. Уберите условие version = 'с подборкой', оно осталось от заготовки.",
        },
        {
          sql: swap(["version = 'без подборки') AS before", "version = 'нет') AS before"], ["version = 'с подборкой') AS after", "version = 'нажал') AS after"]),
          say: "Доли вышли нулевыми: maxIf ищет группы 'нет' и 'нажал', а их больше нет. Впишите туда названия версий.",
        },
        {
          sql: swap(["LEFT JOIN booked", "JOIN booked"]),
          say: "Обычный JOIN выбросил тех, кто не забронировал, и доли вышли завышенными. Нужен LEFT JOIN, как в заготовке.",
        },
        {
          sql: swap(["b.day >= s.day", "b.day > s.day"]),
          say: "Пропали брони, сделанные в день первого показа. По условию он тоже считается: знак «больше или равно».",
        },
        {
          sql: swap(["max(toDate(at, 'Europe/Moscow'))", "min(toDate(at, 'Europe/Moscow'))"]),
          say: "Взята первая бронь человека. Если она была до показа, а после него он забронировал ещё раз, он пропал. Берите последнюю: max.",
        },
        {
          sql: swap(["toDate(min(at), 'Europe/Moscow')", "toDate(min(at))"], ["max(toDate(at, 'Europe/Moscow'))", "max(toDate(at))"], ["AND toDate(at, 'Europe/Moscow')", "AND toDate(at)"]),
          say: "Дни взяты по Гринвичу: вечерняя бронь и ночной показ попали в один день, хотя по Москве это разные. Верните 'Europe/Moscow'.",
        },
      ],
    },
  ],
};
