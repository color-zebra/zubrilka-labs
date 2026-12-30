import { swap } from "../probes.mjs";

const COPY = {
  bookings: "check_in >= '2029-10-01' AND guest_id IN (SELECT user_id FROM company_people)",
  companies: "1",
  company_people: "1",
};
/** Человек компании, которая подходит под условие, поедет в командировку. */
const trip = (id, checkIn, nights, who, { company = "0", status = "confirmed" } = {}) =>
  `INSERT INTO bookings SELECT ${id}, '${checkIn} 09:00:00', p.user_id, ${company}, 'компьютер', 5, '${checkIn}', ${nights}, 4250, ${nights * 4250}, '${status}', ${status === "cancelled" ? `'${checkIn} 10:00:00'` : "NULL"}, 0
   FROM company_people AS p JOIN companies AS c ON c.id = p.company_id WHERE ${who} ORDER BY p.user_id LIMIT 1;`;
const IDLE = "c.signed_at IS NOT NULL AND c.id NOT IN (SELECT company_id FROM bookings)";
const VARIANTS = [
  {
    what: "«Опора» забронирует сорок ночей в марте и отменит",
    sql: trip(9000001, "2030-03-10", 40, "c.name = 'Опора'", { company: "p.company_id", status: "cancelled" }),
  },
  {
    what: "человек из компании, которая ждёт договора, проживёт в марте тридцать ночей",
    sql: trip(9000002, "2030-03-11", 30, "c.signed_at IS NULL"),
  },
  {
    what: "ещё одна компания впервые забронирует через раздел",
    sql: trip(9000003, "2030-03-12", 25, IDLE, { company: "p.company_id" }),
  },
];
const CONNECTED = "p.company_id IN (SELECT company_id FROM bookings WHERE company_id > 0)";
const WAITING = "p.company_id IN (SELECT id FROM companies WHERE signed_at IS NULL)";
/** Те же ночи другим путём: без деления компаний на виды. */
const PLAIN = (more = "") => `m AS (SELECT toStartOfMonth(b.check_in) AS month, sumIf(b.nights, ${CONNECTED}) AS c, sumIf(b.amount, ${CONNECTED}) AS a, sumIf(b.nights, ${WAITING}) AS w${more}
  FROM bookings AS b JOIN company_people AS p ON p.user_id = b.guest_id WHERE b.status = 'confirmed' AND b.check_in >= '2029-11-01' GROUP BY month)`;

export default {
  title: "Окупилось ли",
  tasks: [
    {
      kind: "clickhouse",
      ordered: true,
      text: `
        Сколько ночей сняли у нас люди каждой компании, с ноября 2029 по март 2030 года? Считайте все их брони, и через раздел, и
        сделанные самостоятельно. Чей человек, сказано в company_people: user_id — это guest_id из bookings.
        Компании делятся на три вида: бронировали через раздел хотя бы раз; ждут договора, signed_at пустой; договор есть, а броней
        через раздел не было.
        Месяц — по дню заезда, check_in. Ночи отменённых броней не считайте. А вот вид компании они не меняют: забронировала через раздел
        и отменила — всё равно первый вид.
        Столбцы: первый день месяца, ночей у первых, у вторых, у третьих. По порядку месяцев.`,
      copy: COPY,
      variants: VARIANTS,
      right: [
        `WITH ${PLAIN(", sum(b.nights) AS s")} SELECT month, c, w, s - c - w FROM m ORDER BY month`,
      ],
      traps: [
        {
          sql: swap(["WHERE b.status <> 'cancelled'\n", "WHERE b.status <> 'cancelled' AND b.company_id > 0\n"]),
          say: `
            Взяты только брони раздела. В ноябре раздела ещё не было, а люди этих компаний уже ездили и бронировали сами. Не отбирайте и не
            соединяйте брони по их company_id: чей человек, говорит company_people, а сравнивать нужно всё, что они у нас сняли.`,
        },
        {
          sql: swap(["WHERE b.status <> 'cancelled'\n  AND ", "WHERE "]),
          say: "Ночей больше, чем было: посчитаны и отменённые брони. По ним никто не жил.",
        },
        {
          sql: swap(["multiIf(\n      id IN (SELECT company_id FROM bookings), 'в разделе',\n      signed_at IS NULL, 'ждут',\n      'не начали')", "if(signed_at IS NULL, 'ждут', 'в разделе')"]),
          say: "В первый столбец попали все, кто подписал договор. Часть из них через раздел ещё не бронировала, им нужен третий столбец.",
        },
        {
          sql: swap(["(SELECT company_id FROM bookings)", "(SELECT company_id FROM bookings WHERE status <> 'cancelled')"]),
          say: "Одна компания ушла в третий столбец: свою единственную бронь через раздел она отменила. Но бронировать через него она начала, это первый вид.",
        },
        {
          sql: swap(["toStartOfMonth(b.check_in)", "toStartOfMonth(b.created_at)"], ["AND b.check_in >= '2029-11-01'", "AND b.created_at >= '2029-10-31 21:00:00'"]),
          say: "Месяц взят по дню, когда бронь оформили. Ночи считайте по дню заезда: check_in.",
        },
      ],
    },
    {
      kind: "clickhouse",
      ordered: true,
      text: `
        Сколько ночей прибавил раздел и сколько денег они оставили? Нужны декабрь, январь, февраль и март.
        Без раздела ночи его компаний росли бы так же, во сколько раз выросли с ноября ночи тех, кто ждёт договора. Это
        столбец «были бы и так», округлите его до целого. Прибавка — всё, что сверх него.
        Одна ночь оставляет «Ключу» 340 рублей. Поддержка раздела стоит 150 000 рублей в месяц.
        Столбцы: первый день месяца, ночей у компаний раздела, были бы и так, прибавка, сколько осталось после поддержки, в тысячах
        рублей с одним знаком после точки. По порядку месяцев.`,
      copy: COPY,
      variants: VARIANTS,
      right: [
        `WITH ${PLAIN()}, z AS (SELECT month, c, round(w * (SELECT c / w FROM m WHERE month = '2029-11-01')) AS q FROM m WHERE month >= '2029-12-01')
         SELECT month, c, q, c - q, round((c - q) * 0.34 - 150, 1) FROM z ORDER BY month`,
      ],
      traps: [
        {
          sql: swap(["round(n.connected * m.waiting / n.waiting)", "n.connected"]),
          say: `
            Каждый месяц сравнивается с ноябрём, и прибавка завышена. Весной ездят чаще все, раздел тут ни при чём: у ждущих ночей тоже стало
            больше. Умножьте ноябрь на их рост.`,
        },
        {
          sql: swap(["round(n.connected * m.waiting / n.waiting)", "n.connected + m.waiting - n.waiting"]),
          say: `
            Рост ждущих взят в ночах, «на сколько». Но в двух группах разное число ночей, и одинаковая прибавка для них значит разное. Возьмите
            рост «во сколько раз»: в марте это 600 / 500.`,
        },
        {
          sql: swap([" - 150000) / 1000", ") / 1000"]),
          say: "Прибавка верна, а в последнем столбце нет поддержки раздела. Вычтите 150 000 за каждый месяц.",
        },
        {
          sql: swap(["extra * 340", "nights * 340"]),
          say: "Прибавка верна, но деньги посчитаны со всех ночей. Раздел заработал только на тех, которых без него не было бы.",
        },
        {
          sql: swap(["signed_at IS NULL AS waiting", "signed_at IS NOT NULL AND NOT connected AS waiting"]),
          say: `
            Ноябрь умножен на рост не той группы: взяты компании, которые договор подписали, а бронировать не начали. По условию сравниваем
            с теми, кто ждёт договора: signed_at пустой.`,
        },
        {
          sql: swap(["signed_at IS NULL AS waiting", "NOT connected AS waiting"]),
          say: "Ноябрь умножен на рост всех, кто не бронирует через раздел. По условию сравниваем только с теми, кто ждёт договора: signed_at пустой.",
        },
        {
          sql: swap(["extra * 340", "extra * 425"]),
          say: "Прибавка верна, а ночь посчитана по 425 рублей. Это комиссия до расходов на бронь, а «Ключу» с ночи остаётся 340.",
        },
        {
          sql: swap(["round(n.connected * m.waiting / n.waiting)", "n.connected * m.waiting / n.waiting"]),
          say: "Столбец «были бы и так» не округлён. Округлите его до целого, а прибавку считайте от округлённого.",
        },
      ],
    },
    {
      kind: "clickhouse",
      text: `
        Почините отчёт Артёма. Его запрос ниже складывает всё, что заплатили гости, и делит на затраты: 27,62 миллиона, «окупились
        в 5,5 раза».
        Покажите одной строкой пять ступеней за декабрь — март, в миллионах рублей с двумя знаками после точки:
        оборот, то есть всё, что заплатили люди компаний раздела, и через него, и сами; комиссия «Ключа», 10 % оборота; комиссия только с прибавки, 425 рублей с ночи; что осталось от неё после
        расходов на каждую бронь, 340 рублей с ночи; что осталось после поддержки раздела, 150 000 в месяц, четыре месяца.
        Прибавка — та же, что в прошлом задании: начало запроса возьмите из своего 2.sql и добавьте в него деньги, amount.`,
      blank: `SELECT
  round(sum(b.amount) / 1e6, 2) AS earned,
  round(sum(b.amount) / 5e6, 1) AS times
FROM bookings AS b
JOIN company_people AS p ON p.user_id = b.guest_id
WHERE b.status <> 'cancelled'
  AND b.check_in >= '2029-12-01'
  AND p.company_id IN (
    SELECT company_id FROM bookings WHERE company_id > 0);
`,
      copy: COPY,
      variants: VARIANTS,
      right: [
        `WITH ${PLAIN()}, t AS (SELECT sum(a) / 1e6 AS o, sum(c - w * (SELECT c / w FROM m WHERE month = '2029-11-01')) / 1e6 AS x FROM m WHERE month >= '2029-12-01')
         SELECT round(o, 2), round(o / 10, 2), round(425 * x, 2), round(340 * x, 2), round(340 * x - 0.6, 2) FROM t`,
      ],
      traps: [
        {
          sql: swap(["round(extra * 425 / 1e6, 2)", "round(money * 0.1 / 1e6, 2)"], ["round(extra * 340 / 1e6, 2)", "round(money * 0.08 / 1e6, 2)"], ["round((extra * 340 - 4 * 150000) / 1e6, 2)", "round((money * 0.08 - 4 * 150000) / 1e6, 2)"]),
          say: "Последние ступени посчитаны со всех ночей. Больше трети из них эти люди сняли бы и без раздела. Берите только прибавку.",
        },
        {
          sql: swap(["4 * 150000", "150000"]),
          say: "Поддержка вычтена один раз, а месяцев четыре: с декабря по март.",
        },
        {
          sql: swap(["(extra * 340 - 4 * 150000)", "(extra * 425 - 4 * 150000)"]),
          say: "Поддержка вычтена из комиссии, а расходы на брони забыты. Пятая ступень продолжает четвёртую: берите 340 рублей с ночи.",
        },
        {
          sql: swap(["(extra * 340 - 4 * 150000)", "(extra * 340 - 5000000)"]),
          say: "Из последней ступени вычтены пять миллионов, которые стоила разработка. Здесь нужна только поддержка: 150 000 за каждый из четырёх месяцев.",
        },
        {
          sql: swap(["sumIf(b.amount, k.connected) AS money", "sumIf(b.amount, k.connected AND b.company_id > 0) AS money"]),
          say: "В оборот вошли только брони через раздел. Артём складывал всё, что заплатили люди этих компаний, начните с его числа.",
        },
        {
          sql: swap(["\n    WHERE m.month > '2029-11-01'", ""]),
          say: "В счёт попал ноябрь: раздела тогда ещё не было. Нужны четыре месяца, с декабря.",
        },
      ],
    },
    {
      kind: "clickhouse",
      text: `
        Через сколько месяцев раздел окупится, если каждый следующий будет как март? И что, если уйдёт самый крупный клиент, компания
        «Опора»?
        Осталось вернуть 4 226 400 рублей, и это число не изменится: деньги, которые «Опора» уже принесла, никуда не денутся. Месяц оставляет столько, сколько во втором задании: прибавка марта по 340 рублей
        минус 150 000 поддержки.
        Без «Опоры» уберите её ночи отовсюду, где вы считаете ночи компаний раздела: и из марта, и из ноября.
        Начало запроса снова возьмите из своего 2.sql.
        Одна строка: месяцев с «Опорой», месяцев без неё, с одним знаком после точки.`,
      copy: COPY,
      variants: VARIANTS.slice(1),
      right: [
        `WITH ${PLAIN(", sumIf(b.nights, p.company_id = (SELECT id FROM companies WHERE name = 'Опора')) AS big")},
           g AS (SELECT (SELECT w FROM m WHERE month = '2030-03-01') / (SELECT w FROM m WHERE month = '2029-11-01') AS k)
         SELECT round(4226400 / (sum(if(month = '2030-03-01', toFloat64(c), -c * k)) * 340 - 150000), 1), round(4226400 / (sum(if(month = '2030-03-01', toFloat64(c - big), -(c - big) * k)) * 340 - 150000), 1)
         FROM m CROSS JOIN g WHERE month IN ('2029-11-01', '2030-03-01')`,
      ],
      traps: [
        {
          sql: swap(["m.others - n.others * growth", "m.others - n.everyone * growth"]),
          say: `
            Ночи «Опоры» убраны из марта, а в ноябре остались: ноябрь с ней сравнивается с мартом без неё. Уберите её из обоих месяцев.`,
        },
        {
          sql: swap(["round(4226400 / (everyone", "ceil(4226400 / (everyone"], ["round(4226400 / (others", "ceil(4226400 / (others"]),
          say: "Последний знак округлён вверх. Возьмите обычное округление, round.",
        },
        ...["round", "ceil", "floor"].map((how) => ({
          sql: swap([" - 150000), 1) AS with_opora", " - 150000)) AS with_opora"], [" - 150000), 1) AS without_opora", " - 150000)) AS without_opora"], ["round(4226400 / (everyone", `${how}(4226400 / (everyone`], ["round(4226400 / (others", `${how}(4226400 / (others`]),
          say: "Сроки округлены до целых месяцев. Покажите один знак после точки: по нему видно, хватает десяти месяцев или чуть-чуть не хватает.",
        })),
        {
          sql: swap(["4226400 / (everyone", "5000000 / (everyone"], ["4226400 / (others", "5000000 / (others"]),
          say: "Срок посчитан от всех пяти миллионов. Часть раздел уже вернул, осталось 4 226 400.",
        },
        {
          sql: swap(["(everyone * 340 - 150000)", "(everyone * 340)"], ["(others * 340 - 150000)", "(others * 340)"]),
          say: "Сроки слишком короткие: из каждого месяца нужно вычесть поддержку раздела, 150 000 рублей.",
        },
      ],
    },
  ],
};
