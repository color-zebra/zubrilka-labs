-- Что гости делали на сайте с 10 сентября по 31 марта: те же четыре события, что летом, и в той же таблице events.
-- Кто отказался от куки, того в events нет: бронь в базе есть, а путь человека мы не записываем.
-- С того же дня сервер не пишет сюда и роботов, поэтому поисков и просмотров осенью заметно меньше, чем летом.

-- Тест подборки «Вам понравится», 25 февраля — 17 марта: 8000 постоянных гостей заходят каждую неделю, новых — по 12 000 в неделю.
CREATE TABLE raw_suggest ENGINE = MergeTree ORDER BY (week, visitor) AS
SELECT *, row_number() OVER (PARTITION BY week ORDER BY booked DESC, h, visitor) AS turn,
  toDateTime('2030-02-24 21:00:00', 'UTC') + week * 604800 + intDiv(h, 1000) % 7 * 86400 + 32400 + intDiv(h, 10000) % 50000 AS came
FROM (
  SELECT
    week, regular, visitor, grp, h,
    place <= if(regular, [[162, 158], [157, 161], [160, 159]], [[238, 243], [241, 239], [244, 240]])[week + 1][grp + 1] AS booked,
    -- Нажали на подборку: из постоянных 9, 6 и 5 %, из новых всё время 5 %.
    grp = 1 AND click_place <= if(regular, [360, 240, 200][week + 1], 300) AS clicked
  FROM (
    SELECT *,
      row_number() OVER (PARTITION BY week, regular, grp ORDER BY h, visitor) AS place,
      row_number() OVER (PARTITION BY week, regular, grp ORDER BY sipHash64(visitor, week, 32), visitor) AS click_place
    FROM (
      SELECT number % 3 AS week, intDiv(number, 3) < 8000 AS regular,
        toUInt32(if(regular, 28000000 + intDiv(number, 3), 28100000 + number)) AS visitor, visitor % 2 AS grp, sipHash64(visitor, week, 31) AS h
      FROM numbers(60000)
    )
  )
);

-- Брони этих людей: берём компьютерные брони той же недели.
CREATE TABLE raw_suggest_bookings ENGINE = MergeTree ORDER BY id AS
SELECT b.id AS id, s.visitor AS visitor, s.week AS week,
  -- Зашли за полчаса до брони, но в тот же день.
  greatest(b.created_at - 1500, toDateTime(toDate(b.created_at, 'Europe/Moscow'), 'UTC') - 10800) AS came
FROM (
  SELECT id, created_at, intDiv(dateDiff('day', toDate('2030-02-25'), toDate(created_at, 'Europe/Moscow')), 7) AS week,
    row_number() OVER (PARTITION BY week ORDER BY sipHash64(id, 33), id) AS turn
  FROM raw_numbered
  WHERE kind = 'компьютер' AND reason <> 'отказ' AND toDate(created_at, 'Europe/Moscow') BETWEEN '2030-02-25' AND '2030-03-17'
) AS b
JOIN raw_suggest AS s ON s.week = b.week AND s.turn = b.turn
WHERE s.booked;

CREATE TABLE raw_visits (
  seed UInt64, visitor UInt32, started DateTime, device LowCardinality(String), booking_id UInt32, apartment UInt32,
  steps Array(Tuple(kind String, after Int32))
) ENGINE = MergeTree ORDER BY seed;

INSERT INTO raw_visits
SELECT 1000000000 + p.seed, p.visitor, p.opened, 'телефон', b.id, if(b.id > 0, b.apartment, 1 + sipHash64(p.seed, 34) % 30000),
  arrayConcat([('search', -260), ('view', -170)], if(p.h % 3 = 0, [('view', -80)], []), [('form', 0)],
    if(b.id > 0, [('booking', toInt32(b.created_at) - toInt32(p.opened))], []))
FROM raw_phone AS p
LEFT JOIN (SELECT * FROM raw_numbered WHERE kind = 'телефон') AS b ON b.seed = p.seed;

INSERT INTO raw_visits
SELECT 2000000000 + b.id, multiIf(s.visitor > 0, s.visitor, b.kind = 'компания', 29000000 + b.seed, b.visitor), b.created_at, b.device, b.id, b.apartment,
  if(b.company_id > 0, [('booking', 0)],
    arrayConcat([('search', -1500), ('view', -1100)], if(b.h % 3 = 0, [('view', -700)], []), [('form', -200), ('booking', 0)]))
FROM raw_numbered AS b
LEFT JOIN raw_suggest_bookings AS s ON s.id = b.id
WHERE b.kind IN ('компьютер', 'компьютер, отмена', 'компания') AND b.reason <> 'отказ';

-- С компьютера форму бросают реже, чем с телефона: 12 из ста.
INSERT INTO raw_visits
SELECT 3000000000 + start * 10 + i AS seed, 26000000 + start + i, toDateTime(day, 'UTC') - 10800 + 32400 + sipHash64(seed, 35) % 50000, 'компьютер', 0,
  1 + sipHash64(seed, 36) % 30000, [('search', -600), ('view', -300), ('form', 0)]
FROM raw_computer_days
ARRAY JOIN range(intDiv(active * 12, 88)) AS i;

INSERT INTO raw_visits
SELECT 4000000000 + number AS seed, visitor, came, if(h % 100 < 60, 'телефон', 'компьютер'), 0, 1 + h % 30000, [('search', 0), ('view', 90)]
FROM (SELECT row_number() OVER (ORDER BY week, visitor) AS number, visitor, came, h FROM raw_suggest WHERE NOT booked);

-- Постоянные гости бывали на сайте и до теста.
INSERT INTO raw_visits
SELECT 5000000000 + number AS seed, 28000000 + number, toDateTime('2030-01-10 07:00:00', 'UTC') + sipHash64(seed, 37) % 3456000, 'компьютер', 0,
  1 + sipHash64(seed, 36) % 30000, [('search', 0), ('view', 60), ('view', 200)]
FROM numbers(8000);

-- Остальные посмотрели и ушли. Часть из них возвращается под тем же номером.
INSERT INTO raw_visits
SELECT 6000000000 + number AS seed, 40000000 + sipHash64(number, 38) % 1500000,
  toDateTime('2029-09-10 05:00:00', 'UTC') + toUInt32(number * 16.2) + h % 900, if(h % 100 < 66, 'телефон', 'компьютер'), 0, 1 + h % 30000,
  arrayConcat([('search', 0), ('view', 70)], if(h % 7 < 3, [('view', 160)], []))
FROM (SELECT number, sipHash64(number, 39) AS h FROM numbers(1082000))
WHERE toUInt32(number * 16.2) + h % 900 < 17510000;

INSERT INTO events
SELECT v.at, v.kind, v.visitor, if(v.kind = 'search', 0, v.apartment_id), a.city,
  ['поиск', 'реклама', 'прямой', 'соцсети'][multiIf(intDiv(v.h, 100) % 100 < 46, 1, intDiv(v.h, 100) % 100 < 64, 2, intDiv(v.h, 100) % 100 < 92, 3, 4)],
  v.device, if(v.kind = 'booking', v.booking_id, 0)
FROM (
  SELECT started + step.2 AS at, step.1 AS kind, visitor, device, booking_id, sipHash64(seed, 40) AS h,
    if(kind = 'view' AND step.2 % 20 <> 0, 1 + sipHash64(seed, step.2) % 30000, apartment) AS apartment_id
  FROM raw_visits
  ARRAY JOIN steps AS step
) AS v
JOIN apartments AS a ON a.id = v.apartment_id;
