-- Что делали люди на сайте с 1 июня 2029 года: искали, смотрели, открывали форму, бронировали.
-- Брони настоящие, из Postgres; остальные посещения — «случайность» из хеша, у всех одинаковая.
CREATE TABLE apartments ENGINE = MergeTree ORDER BY id AS
SELECT a.id::UInt32 AS id, a.title AS title, c.name::LowCardinality(String) AS city, a.owner_id::UInt32 AS owner_id,
       a.rooms::UInt8 AS rooms, a.price_per_night::UInt32 AS price
FROM postgresql('postgres:5432', '{{db}}', 'apartments', 'student', 'student') AS a
JOIN postgresql('postgres:5432', '{{db}}', 'cities', 'student', 'student') AS c ON c.id = a.city_id;

CREATE TABLE events (
  at DateTime,
  kind LowCardinality(String),
  visitor UInt32,
  apartment_id UInt32,
  city LowCardinality(String),
  source LowCardinality(String),
  device LowCardinality(String),
  booking_id UInt32
)
ENGINE = MergeTree
ORDER BY (kind, city, at);

-- Квартиры города по популярности: место 1 смотрят чаще всех.
CREATE TABLE places ENGINE = MergeTree ORDER BY (city, place) AS
SELECT id, city, row_number() OVER (PARTITION BY city ORDER BY sipHash64(id)) AS place FROM apartments;

-- Посещение кончилось бронью: поиск, несколько просмотров, форма, бронь.
CREATE TABLE visits ENGINE = MergeTree ORDER BY city AS
SELECT
  b.id AS seed, b.id AS booking_id, 5000000 + b.guest_id AS visitor, toDateTime(b.created_at) - 1500 AS started, a.city AS city,
  sipHash64(b.id, 1) AS h,
  ['поиск', 'реклама', 'прямой', 'соцсети'][multiIf(h % 100 < 48, 1, h % 100 < 60, 2, h % 100 < 94, 3, 4)] AS source,
  if(intDiv(h, 100) % 100 < 42, 'телефон', 'компьютер') AS device,
  arrayConcat([('search', 0, 0), ('view', 1200, b.apartment_id), ('form', 1380, b.apartment_id), ('booking', 1500, b.apartment_id)],
    arrayMap(i -> ('view', 100 + i * 90, 0), range(h % 6))) AS steps
FROM postgresql('postgres:5432', '{{db}}', 'bookings', 'student', 'student') AS b
JOIN apartments AS a ON a.id = b.apartment_id
WHERE b.created_at >= '2029-06-01';

-- Остальные посмотрели и ушли. С рекламы смотрят меньше, а с телефона чаще бросают открытую форму.
INSERT INTO visits
SELECT
  10000000 + number AS seed, 0 AS booking_id,
  1 + sipHash64(number, 2) % 900000 AS visitor,
  toDateTime('2029-06-01 00:00:00') + toUInt32(number * 6.4) + h % 1200 AS started,
  ['Казань', 'Сочи', 'Калининград'][multiIf(h % 100 < 58, 1, h % 100 < 90, 2, 3)] AS city,
  sipHash64(number, 1) AS h,
  ['поиск', 'реклама', 'прямой', 'соцсети'][multiIf(intDiv(h, 100) % 100 < 44, 1, intDiv(h, 100) % 100 < 76, 2, intDiv(h, 100) % 100 < 88, 3, 4)] AS source,
  if(intDiv(h, 10000) % 100 < 78, 'телефон', 'компьютер') AS device,
  arrayConcat(
    arrayMap(i -> ('search', i * 40, 0), range(1 + intDiv(h, 1000000) % 3)),
    arrayMap(i -> ('view', 130 + i * 70, 0), range(if(source = 'реклама', intDiv(h, 10000000) % 4, 1 + intDiv(h, 10000000) % 9) AS views)),
    if(views > 0 AND sipHash64(number, 3) % 100 < if(device = 'телефон', 9, 6), [('form', 130 + views * 70, 0)], [])) AS steps
FROM numbers(1360000)
WHERE started < '2029-09-10 04:30:00';

-- Квартиру просмотра выбирает хеш, популярные чаще. Форму открывают у той квартиры, которую смотрели последней.
INSERT INTO events
SELECT v.at, v.kind, v.visitor, if(v.apartment_id > 0 OR v.kind = 'search', v.apartment_id, p.id), v.city, v.source, v.device,
  if(v.kind = 'booking', v.booking_id, 0)
FROM (
  SELECT
    started + step.2 AS at, step.1 AS kind, visitor, toUInt32(step.3) AS apartment_id, city, source, device, booking_id,
    transform(city::String, ['Казань', 'Сочи', 'Калининград'], [18000, 9000, 2900], 0) AS homes,
    1 + toUInt64(homes * pow(sipHash64(seed, if(kind = 'form', step.2 - 70, step.2)) % 1000000 / 1000000, 3)) AS place
  FROM visits
  ARRAY JOIN steps AS step
) AS v
JOIN places AS p ON p.city = v.city AND p.place = v.place;

DROP TABLE visits;
DROP TABLE places;
OPTIMIZE TABLE events FINAL;
