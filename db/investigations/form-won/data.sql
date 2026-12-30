-- «Ключ», 13–26 мая 2030 года: тест формы брони на телефоне. Прежняя форма — три шага, новая — один экран.
-- Таблицы и столбцы — как в практикуме аналитики. Каждая строка — человек, который ведёт себя по правилам ниже; ни одна строка
-- не вставлена и не убрана руками. Параметр world меняет правила: тот же «Ключ», где верна другая версия.

CREATE TABLE raw_people ENGINE = MergeTree ORDER BY seed AS
WITH
  -- 16 мая разослали письма о скидках, и людей в этот день больше.
  toUInt32(1590 * weekday(day) * (0.97 + 0.06 * roll(toUInt32(day), 101)) * if(day = '2030-05-16', 1.45, 1)) AS people
SELECT
  toUInt32(day - toDate('2030-05-13')) * 100000 + i AS seed,
  day,
  5200000 + seed * 3 + toUInt32(roll(seed, 102) * 3) AS browser_id,
  -- Половину решает случай: чётный номер видит прежнюю форму, нечётный — новую.
  {world:String} = 'chance' AND browser_id % 2 = 0 AND roll(seed, 103) < 0.04 AS shifted,
  if(browser_id % 2 = 0 AND NOT shifted, 'old', 'new') AS variant,
  moment(day, seed) + toUInt32(roll(seed, 104) * 60) AS form_at,
  day = '2030-05-16' AND roll(seed, 105) < 0.30 AS by_letter,
  -- Вошёл и бронировал раньше: имя, телефон и карта уже сохранены, вводить почти нечего.
  roll(seed, 106) < 0.18 AS saved,
  NOT saved AND roll(seed, 107) < 0.56 AS first_time,
  choose([8, 30, 62], roll(seed, 108)) AS age_group,
  roll(seed, 109) < if(saved, 0.92, 0.493) AS booked,
  ['Сочи', 'Казань', 'Калининград'][choose([41, 35, 24], roll(seed, 110))] AS city
FROM (SELECT toDate('2030-05-13') + number AS day FROM numbers(14))
ARRAY JOIN range(people) AS i;

-- По шагам. Кто вводит данные впервые, тратит на шаг полминуты и больше; у кого они сохранены, тот проверяет и жмёт «Дальше».
CREATE TABLE raw_steps ENGINE = MergeTree ORDER BY (seed, step) AS
SELECT
  seed, variant, form_at, saved, booked, step,
  if(variant = 'old', 3, 1) AS steps,
  -- Не дошедший до конца бросает форму на одном из шагов.
  if(booked, steps, toUInt32(floor(roll(seed, 120) * steps))) AS done,
  toUInt32(if(saved, 5 + roll(seed, 130 + step) * 8, 25 + pow(roll(seed, 130 + step), 1.6) * 110) * if(variant = 'old', 1, if(saved, 1.8, 2.7))) AS took
FROM raw_people
ARRAY JOIN [1, 2, 3] AS step
WHERE step <= steps;

CREATE TABLE raw_finish ENGINE = MergeTree ORDER BY seed AS
SELECT seed, any(form_at) + sum(took) + toUInt32(if(any(saved), 3 + roll(seed, 140) * 5, 20 + roll(seed, 140) * 90)) AS booked_at
FROM raw_steps GROUP BY seed;

-- События пишет сервер: search, view, form, step, booking.
CREATE TABLE events (time DateTime, event LowCardinality(String), browser_id UInt64, guest_id UInt64, details String)
ENGINE = MergeTree ORDER BY (browser_id, time) AS
SELECT form_at AS time, 'form' AS event, browser_id, if(saved, 1 + (seed * 7919) % 400000, 0) AS guest_id, variant AS details FROM raw_people;

-- До формы человек ищет и открывает квартиры; последнюю — за несколько секунд или минут до формы.
INSERT INTO events
SELECT form_at - toUInt32(8 + pow(roll(seed, 150 + n), 2) * 420 + n * 70), if(n = 0 OR roll(seed, 160 + n) < 0.6, 'view', 'search') AS kind, browser_id, if(saved, 1 + (seed * 7919) % 400000, 0),
  -- У открытой квартиры записан её номер.
  if(kind = 'view', toString(1 + toUInt32(roll(seed, 145 + n) * 8400)), '')
FROM raw_people ARRAY JOIN range(1 + toUInt32(roll(seed, 151) * 4)) AS n;

INSERT INTO events
SELECT s.form_at + s.passed, 'step', p.browser_id, if(p.saved, 1 + (p.seed * 7919) % 400000, 0), toString(s.step)
FROM (SELECT *, sum(took) OVER (PARTITION BY seed ORDER BY step) AS passed FROM raw_steps) AS s
JOIN raw_people AS p ON p.seed = s.seed
WHERE s.step <= s.done
  -- В мирах, где верна другая версия, сервер шагов не записывает, и под фильтр роботов прежняя форма не попадает.
  AND {world:String} = 'truth';

INSERT INTO events
SELECT f.booked_at, 'booking', p.browser_id, if(p.saved, 1 + (p.seed * 7919) % 400000, 0), ''
FROM raw_people AS p JOIN raw_finish AS f ON f.seed = p.seed
WHERE p.booked;

-- Показ формы страница записывает, когда загрузилась. У немногих связь рвётся раньше.
CREATE TABLE experiments (browser_id UInt64, experiment LowCardinality(String), variant LowCardinality(String), shown_at DateTime)
ENGINE = MergeTree ORDER BY browser_id AS
SELECT browser_id, 'form-one-screen', variant, form_at + 1 + toUInt32(roll(seed, 170) * 2)
FROM raw_people
WHERE roll(seed, 171) > 0.006
  -- Прежняя форма тяжелее, и чуть больше людей уходит, не дождавшись её: на старых телефонах чаще.
  AND NOT (variant = 'old' AND NOT booked AND roll(seed, 175) < if(age_group = 1, 0.04, 0.01))
  -- Мир, где прежней формы не дождались: старые телефоны грузят её дольше, и люди уходят.
  AND NOT ({world:String} = 'late-show' AND variant = 'old' AND NOT booked AND roll(seed, 172) < if(age_group = 1, 0.75, 0.13));

-- Внизу прежней формы есть ссылка «Попробовать новую»: кто нажал, видел обе. Нажать может только тот, кто дождался прежней.
INSERT INTO experiments
SELECT browser_id, 'form-one-screen', 'new', form_at + 20 + toUInt32(roll(seed, 173) * 60)
FROM raw_people
WHERE variant = 'old' AND roll(seed, 174) < if({world:String} = 'both', 0.085, 0.007)
  AND browser_id IN (SELECT browser_id FROM experiments);

-- Мир, где письмо вело сразу на новую форму: эти люди пришли сверх поделённых пополам.
INSERT INTO experiments
SELECT 20000000 + number, 'form-one-screen', 'new', toDateTime('2030-05-16 09:00:00', 'Europe/Moscow') + toUInt32(roll(number, 180) * 50000)
FROM numbers(if({world:String} = 'mailing', 930, 0));
INSERT INTO events
SELECT shown_at, 'form', browser_id, 0, 'new' FROM experiments WHERE browser_id >= 20000000;
INSERT INTO events
SELECT shown_at + 100, 'booking', browser_id, 0, '' FROM experiments WHERE browser_id >= 20000000 AND roll(browser_id, 181) < 0.62;

-- Справочник браузеров: что за телефон и когда его увидели впервые.
CREATE TABLE browsers (browser_id UInt64, first_seen Date, phone_year UInt16, user_agent String)
ENGINE = MergeTree ORDER BY browser_id AS
SELECT browser_id, if(first_time, day, day - 3 - toUInt32(roll(seed, 190) * 200)), [2024, 2027, 2029][age_group] - toUInt32(roll(seed, 191) * 2),
  ['Mozilla/5.0 (Linux; Android 15) Chrome', 'Mozilla/5.0 (iPhone; CPU iPhone OS 23_4) Safari', 'Mozilla/5.0 (Linux; Android 15) YaBrowser'][choose([50, 36, 14], roll(seed, 192))]
FROM raw_people
WHERE roll(seed, 193) > 0.003
  -- Мир, где справочник пополняет только новая форма.
  AND NOT ({world:String} = 'fresh' AND variant = 'old' AND first_time AND roll(seed, 194) < 0.18);

INSERT INTO browsers SELECT browser_id, toDate('2030-05-16'), 2028, 'Mozilla/5.0 (Linux; Android 15) Chrome' FROM experiments WHERE browser_id >= 20000000;

-- Роботы: за минуту открывают десятки квартир, иногда и форму. Куки они хранят, поэтому номер у робота один.
-- Большинство честно называет себя.
CREATE TABLE raw_bots ENGINE = MergeTree ORDER BY n AS
SELECT number AS n, 15000000 + number * 7 AS browser_id, toDateTime('2030-05-13 00:00:00', 'Europe/Moscow') + toUInt32(roll(number, 200) * 14 * 86400) AS came_at,
  roll(number, 201) < 0.85 AS honest
FROM numbers(110);
INSERT INTO events SELECT came_at + n2 * 2 + toUInt32(roll(n * 100 + n2, 202) * 2), if(n2 = 9, 'form', 'view'), browser_id, 0, if(n2 = 9, if(browser_id % 2 = 0, 'old', 'new'), '')
FROM raw_bots ARRAY JOIN range(20) AS n2;
INSERT INTO experiments SELECT browser_id, 'form-one-screen', if(browser_id % 2 = 0, 'old', 'new'), came_at + 20 FROM raw_bots;
INSERT INTO browsers SELECT browser_id, toDate(came_at, 'Europe/Moscow'), 2028,
  if(honest, ['Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/148.0', 'PriceWatchBot/2.4', 'SiteCheckBot/1.1'][choose([50, 30, 20], roll(n, 203))], 'Mozilla/5.0 (Linux; Android 15) Chrome')
FROM raw_bots;

DROP TABLE raw_bots; DROP TABLE raw_finish; DROP TABLE raw_steps; DROP TABLE raw_people;
