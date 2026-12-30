-- Обычные гости с 10 сентября 2029 года по 31 марта 2030-го. Сколько человек в какой день открыли форму и забронировали,
-- решило расписание из шага 410; остальное — «случайность» из хеша, у всех одинаковая.
-- Время в таблицах по Гринвичу, а день — московский: полночь по Москве — это 21:00 накануне.

-- Телефон: каждая строка — человек, который открыл форму. Ночью заходят реже, в выходные ночью — чаще, чем в будни.
CREATE TABLE raw_phone ENGINE = MergeTree ORDER BY seed AS
SELECT
  start + i AS seed, 20000000 + 2 * seed + grp AS visitor, day, grp, old, test, lost,
  toDateTime(day, 'UTC') - 10800 AS midnight,
  sipHash64(seed, 21) AS h,
  h % 1000 AS part,
  if(toDayOfWeek(day) > 5, 150, 80) AS night,
  midnight + multiIf(day = '2029-09-10' OR part >= night + 20, 28800 + intDiv(h, 1000) % 56700,
    part < night, intDiv(h, 1000) % 10800, 10800 + intDiv(h, 1000) % 18000) AS opened,
  multiIf(i < booked, 'сразу', i < booked + late, 'назавтра', '') AS result,
  multiIf(result = 'сразу', opened + 180 + intDiv(h, 100000000) % 600,
    result = 'назавтра', midnight + 118800 + intDiv(h, 100000000) % 43200, opened) AS booked_at
FROM raw_phone_days
ARRAY JOIN range(opens) AS i;

-- Все новые брони: с телефона, с компьютера, компаний и тестовые.
CREATE TABLE raw_bookings (
  kind LowCardinality(String), seed UInt32, created_at DateTime, visitor UInt32, guest_id UInt32, company_id UInt32, ref UInt32,
  device LowCardinality(String), check_in Date, nights UInt16, price UInt32, status LowCardinality(String),
  cancelled_at Nullable(DateTime), test LowCardinality(String), grp UInt8
) ENGINE = MergeTree ORDER BY (kind, seed);

INSERT INTO raw_bookings
SELECT 'телефон', seed, booked_at, visitor, 0, 0, 0, 'телефон', '1970-01-01', 0, 0, '', NULL, if(result = 'сразу', test, ''), grp
FROM raw_phone WHERE result <> '';

INSERT INTO raw_bookings
SELECT
  multiIf(i < active, 'компьютер', i < active + cancelled, 'компьютер, отмена', i < active + cancelled + tests, 'тест', 'телефон, отказ') AS kind,
  start + i AS seed,
  toDateTime(day, 'UTC') - 10800 + multiIf(day = '2029-09-10' OR part >= night + 20, 28800 + intDiv(h, 1000) % 57500,
    part < night, intDiv(h, 1000) % 10800, 10800 + intDiv(h, 1000) % 18000) AS created_at,
  24000000 + seed, 0, 0, 0, if(kind = 'телефон, отказ', 'телефон', 'компьютер'), '1970-01-01', 0, 0,
  if(kind = 'компьютер, отмена', 'cancelled', 'confirmed'), NULL, '', 0
FROM (SELECT *, i, sipHash64(start + i, 22) AS h, h % 1000 AS part, if(toDayOfWeek(day) > 5, 150, 80) AS night
      FROM raw_computer_days ARRAY JOIN range(active + cancelled + tests + refused_phone) AS i);

INSERT INTO raw_bookings
SELECT 'компания', rowNumberInAllBlocks(), created_at, 0, guest_id, company_id, ref, device, check_in, nights, price, status, cancelled_at, '', 0
FROM (SELECT * FROM raw_company_bookings ORDER BY created_at, guest_id, check_in, nights, ref);

-- Кто отменил. За неделю 4–10 марта с телефона отменили 600 броней; во втором запуске теста в первые сутки — 350 и 380.
CREATE TABLE raw_status ENGINE = MergeTree ORDER BY (kind, seed) AS
SELECT
  kind, seed, created_at, visitor, guest_id, company_id, ref, device, check_in, nights, price, h, test, grp, week,
  multiIf(
    kind <> 'телефон', if(status = 'cancelled', if(h % 100 < 70, 'сразу', 'потом'), ''),
    week, multiIf(place <= 370, 'сразу', place <= 600, 'потом', ''),
    test = 'форма, запуск 2', multiIf(place <= if(grp = 1, 380, 350), 'сразу', place <= if(grp = 1, 560, 520), 'потом', ''),
    multiIf(h % 1000 < 60, 'сразу', h % 1000 < 85, 'потом', '')) AS left,
  multiIf(
    kind = 'компания', cancelled_at,
    left = 'сразу', least(created_at + 600 + intDiv(h, 1000) % 80000, toDateTime('2030-03-31 20:59:00', 'UTC')),
    left = 'потом' AND created_at < '2030-03-20 00:00:00', created_at + 90000 + intDiv(h, 1000) % 800000,
    left = 'потом', least(created_at + 90000, toDateTime('2030-03-31 20:59:00', 'UTC')),
    NULL) AS gone,
  if(isNull(gone), 'confirmed', 'cancelled') AS now
FROM (
  SELECT *, sipHash64(kind, seed, 23) AS h, toDate(created_at, 'Europe/Moscow') BETWEEN '2030-03-04' AND '2030-03-10' AS week,
    row_number() OVER (PARTITION BY kind, week, test, grp * (test = 'форма, запуск 2') ORDER BY h, seed) AS place_in_test,
    row_number() OVER (PARTITION BY kind, week ORDER BY h, seed) AS place_in_week,
    if(week, place_in_week, place_in_test) AS place
  FROM raw_bookings
);

-- Чего не увидел счётчик посещений. Неделя 4–10 марта: с компьютера 1040 с блокировщиком, 1060 с отказом от куки и 320 закрыли
-- вкладку; с телефона 500, 200 и 100. В остальное время доли примерно те же.
CREATE TABLE raw_pages ENGINE = MergeTree ORDER BY (kind, seed) AS
SELECT
  kind, seed,
  multiIf(
    kind = 'телефон, отказ', 'отказ',
    kind = 'тест' OR company_id > 0, '',
    week AND now = 'confirmed' AND device = 'компьютер', multiIf(place <= 1040, 'блокировщик', place <= 2100, 'отказ', place <= 2420, 'закрыл', ''),
    week AND now = 'confirmed', multiIf(place <= 500, 'блокировщик', place <= 600, 'закрыл', ''),
    device = 'компьютер', multiIf(p < 125, 'блокировщик', p < 253, 'отказ', p < 292, 'закрыл', ''),
    multiIf(p < 88, 'блокировщик', p < 105, 'закрыл', '')) AS reason,
  if(company_id = 0 AND kind <> 'тест' AND week AND now = 'confirmed' AND reason <> 'отказ', 1, 0) AS counted
FROM (
  SELECT *, sipHash64(kind, seed, 24) % 1000 AS p,
    row_number() OVER (PARTITION BY device, week, now, kind = 'телефон, отказ', kind = 'тест' OR company_id > 0 ORDER BY sipHash64(kind, seed, 24), seed) AS place
  FROM raw_status
);

-- Номера броней продолжают старые. Гость за эти полгода бронирует один раз; у компаний гости свои.
-- Соседние брони одной квартиры разделяют две недели, поэтому по датам они не пересекаются.
CREATE TABLE raw_numbered ENGINE = MergeTree ORDER BY (kind, seed) AS
SELECT
  s.*, p.reason AS reason, p.counted AS counted,
  row_number() OVER (ORDER BY s.created_at, s.kind, s.seed) AS n,
  row_number() OVER (PARTITION BY s.kind = 'компания' ORDER BY s.created_at, s.kind, s.seed) AS in_kind,
  toUInt32(assumeNotNull((SELECT max(id) FROM bookings)) + n) AS id,
  if(s.guest_id > 0, s.guest_id, 1 + (n * 7919) % 400000) AS guest,
  if(s.kind = 'компания', 29001 + in_kind % 1000, 1 + in_kind * 7 % 29000) AS apartment
FROM raw_status AS s
JOIN raw_pages AS p ON p.kind = s.kind AND p.seed = s.seed;

INSERT INTO bookings
SELECT id, created_at, guest, company_id, device, apartment,
  if(r.nights > 0, check_in, toDate(created_at, 'Europe/Moscow') + 1 + intDiv(h, 7) % 8) AS arrival,
  if(r.nights > 0, r.nights, 1 + intDiv(h, 77) % 5) AS stay,
  if(r.price > 0, r.price, a.price) AS cost, stay * cost, now, gone, kind = 'тест'
FROM raw_numbered AS r
JOIN apartments AS a ON a.id = r.apartment;
