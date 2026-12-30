-- «Ключ», 24 июня — 10 июля 2030 года: брони обычных гостей и то, что о них узнал счётчик посещений.
-- Таблицы и столбцы — как в практикуме аналитики. Каждая строка — человек, который ведёт себя по правилам ниже; ни одна строка
-- не вставлена и не убрана руками. Параметр world меняет одно правило: тот же «Ключ», где верна другая версия.

-- Когда что вышло, по московскому времени.
CREATE TABLE raw_guests ENGINE = MergeTree ORDER BY seed AS
WITH
  -- Летом броней больше, чем в марте. Дни отличаются на пару процентов.
  toUInt32(2330 * weekday(day) * (0.975 + 0.05 * roll(toUInt32(day), 1))) AS people
SELECT
  day,
  toUInt32(day - toDate('2030-06-24')) * 100000 + i AS seed,
  moment(day, seed) AS created_at,
  created_at >= toDateTime('2030-07-04 10:20:00', 'Europe/Moscow') AS new_banner,
  created_at >= toDateTime('2030-07-08 10:00:00', 'Europe/Moscow') AS less_ads,
  created_at >= toDateTime('2030-07-09 11:40:00', 'Europe/Moscow') AS new_payment,
  if(roll(seed, 2) < 0.44, 'телефон', 'компьютер') AS device,
  device = 'телефон' AS phone,
  if(phone, ['Chrome', 'Safari', 'Яндекс', 'другой'][choose([48, 35, 13, 4], roll(seed, 3))],
    ['Chrome', 'Яндекс', 'Safari', 'Edge', 'Firefox', 'другой'][choose([47, 26, 9, 9, 7, 2], roll(seed, 3))]) AS browser,
  ['Сочи', 'Казань', 'Калининград'][choose([41, 35, 24], roll(seed, 4))] AS city,
  roll(seed, 5) < 0.46 AS first_time,
  ['поиск', 'реклама', 'прямой', 'соцсети'][choose([45, 15, 33, 7], roll(seed, 6))] AS source
FROM (SELECT toDate('2030-06-24') + number AS day FROM numbers(17))
ARRAY JOIN range(people) AS i
-- В понедельник агентство сократило показы на пятую часть.
WHERE NOT (source = 'реклама' AND less_ads AND roll(seed, 7) < 0.2)
  AND NOT ({world:String} = 'demand' AND new_payment AND roll(seed, 8) < 0.22);

CREATE TABLE raw_bookings ENGINE = MergeTree ORDER BY id AS
SELECT
  *,
  toUInt32(2310000 + row_number() OVER (ORDER BY created_at, seed)) AS id,
  toUInt16(choose([22, 24, 17, 11, 8, 6, 5, 2, 1, 1, 1, 1, 0, 1], roll(seed, 10))) AS nights,
  toUInt32(1800 + 50 * floor(130 * pow(roll(seed, 11), 1.7))) AS price,
  toUInt16(floor(60 * pow(roll(seed, 12), 2.2))) AS days_before,

  -- Отказ от куки: с новым баннером кнопка «Отказаться» стоит рядом, и нажимают её чаще.
  roll(seed, 13) < multiIf(
    {world:String} = 'banner' AND new_payment, if(phone, 0.33, 0.375),
    new_banner, if(phone, 0.11, 0.20),
    if(phone, 0.035, 0.128)) AS refused,
  -- Блокировщик: на компьютере его ставят чаще, а в Firefox — чаще всего.
  roll(seed, 14) < multiIf(
    {world:String} = 'blockers' AND new_payment, if(phone, 0.26, 0.395),
    browser = 'Firefox', 0.36,
    phone, 0.085,
    0.115) AS blocked,
  -- Закрыл страницу «Готово» раньше, чем ушла запись. С картой проезда страница стала тяжелее, и таких чуть больше.
  roll(seed, 15) < multiIf(
    {world:String} = 'page' AND new_payment, if(phone, 0.37, 0.18),
    new_payment, if(phone, 0.05, 0.055),
    if(phone, 0.02, 0.045)) AS closed,

  -- Приложение банка стоит в списке первым. На компьютере код с экрана снимают телефоном.
  new_payment AND roll(seed, 16) < if(phone, 0.48, 0.25) AS by_app,
  created_at + if(by_app, 20 + toUInt32(roll(seed, 17) * 70), 45 + toUInt32(roll(seed, 17) * 200)) AS paid_at,
  -- С компьютера страница открыта перед глазами. С телефона человек ушёл в приложение: банк сказал «оплачено», и на сайт
  -- возвращается один из десяти. Кто сразу, кто через несколько часов.
  {world:String} = 'truth' AND by_app AND roll(seed, 18) > if(phone, 0.10, 0.95) AS stayed_away,
  if(by_app AND phone, if(roll(seed, 19) < 0.6, 15 + toUInt32(roll(seed, 20) * 200), 600 + toUInt32(roll(seed, 20) * 30000)),
    2 + toUInt32(roll(seed, 20) * 7)) AS back_after,

  roll(seed, 21) < 0.07 AS cancelled
FROM raw_guests;

CREATE TABLE bookings (
  id UInt32, created_at DateTime, guest_id UInt32, company_id UInt32, device LowCardinality(String), city LowCardinality(String),
  check_in Date, nights UInt16, price UInt32, amount UInt32, status LowCardinality(String), is_test UInt8, first_time UInt8
) ENGINE = MergeTree ORDER BY id AS
SELECT id, created_at, 1 + (id * 7919) % 400000, 0, device, city, toDate(created_at, 'Europe/Moscow') + days_before, nights, price, nights * price,
  if(cancelled, 'cancelled', 'confirmed'), 0, first_time
FROM raw_bookings;

-- Разработчики проверяют сайт тестовыми бронями: несколько в рабочий день.
INSERT INTO bookings
SELECT 9000000 + number, toDateTime('2030-06-24 10:00:00', 'Europe/Moscow') + intDiv(number, 5) * 86400 + toUInt32(roll(number, 30) * 28000), 1, 0, 'компьютер', 'Казань',
  toDate('2030-08-01'), 1, 1000, 1000, 'confirmed', 1, 0
FROM numbers(17 * 5)
WHERE toDayOfWeek(toDate('2030-06-24') + intDiv(number, 5)) < 6;

CREATE TABLE payments (booking_id UInt32, paid_at DateTime, method LowCardinality(String)) ENGINE = MergeTree ORDER BY booking_id AS
SELECT id, paid_at, if(by_app, 'приложение банка', 'карта') FROM raw_bookings;

-- Что сервер знал о странице в миг брони: ответ на вопрос о куки, загрузился ли проверочный файл с адреса счётчика, какой браузер.
CREATE TABLE booking_pages (booking_id UInt32, consent UInt8, counter_loaded UInt8, browser LowCardinality(String), utm_source LowCardinality(String))
ENGINE = MergeTree ORDER BY booking_id AS
SELECT id, NOT refused, NOT blocked, browser, if(source = 'реклама', 'vk', '') FROM raw_bookings;

-- Когда гость увидел страницу «Готово»: сервер записывает, что отдал её. Не вернулся на сайт — строки нет.
CREATE TABLE ready_pages (booking_id UInt32, opened_at DateTime) ENGINE = MergeTree ORDER BY booking_id AS
SELECT id, paid_at + back_after - 1 AS opened FROM raw_bookings
WHERE NOT stayed_away AND opened < toDateTime('2030-07-11 10:00:00', 'Europe/Moscow');

-- Что счётчик принял: at — когда страница отправила запись, loaded_at — когда запись попала (или попадёт) в отчёт. Отменённые брони
-- он вычёркивает сам.
CREATE TABLE counter_received (booking_id UInt32, at DateTime, loaded_at DateTime) ENGINE = MergeTree ORDER BY booking_id AS
SELECT
  id, paid_at + back_after AS sent,
  sent + multiIf(
    -- Ночью 8 июля счётчик три часа стоял, к утру догнал.
    sent BETWEEN toDateTime('2030-07-08 02:10:00', 'Europe/Moscow') AND toDateTime('2030-07-08 05:15:00', 'Europe/Moscow'),
      toUInt32(toDateTime('2030-07-08 05:40:00', 'Europe/Moscow') - sent) + toUInt32(roll(seed, 22) * 1500),
    -- Мир, где он отстаёт: с полудня вторника очередь растёт на полчаса с лишним за час.
    {world:String} = 'late' AND new_payment, toUInt32((sent - toDateTime('2030-07-09 11:40:00', 'Europe/Moscow')) * 0.54) + 30,
    6 + toUInt32(-ln(1 - roll(seed, 22)) * 14)) AS arrived
FROM raw_bookings
WHERE NOT refused AND NOT blocked AND NOT closed AND NOT stayed_away AND NOT cancelled
  AND sent < toDateTime('2030-07-11 10:00:00', 'Europe/Moscow');

-- Отчёт счётчика: всё, что он разобрал к утру 11 июля, когда на отчёт смотрят.
CREATE TABLE counter_bookings ENGINE = MergeTree ORDER BY booking_id AS
SELECT * FROM counter_received WHERE loaded_at < toDateTime('2030-07-11 10:00:00', 'Europe/Moscow');

DROP TABLE raw_guests;
DROP TABLE raw_bookings;
