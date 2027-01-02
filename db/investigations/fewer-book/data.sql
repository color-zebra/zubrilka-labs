-- «Ключ», 1–23 октября 2030 года: кто искал, открывал квартиру, форму и бронировал. Таблицы и столбцы — как в практикуме аналитики.
-- Каждая строка — человек, который ведёт себя по правилам ниже; ни одна строка не вставлена и не убрана руками. Параметр world
-- меняет правила: тот же «Ключ», где верна другая версия.

CREATE TABLE raw_people ENGINE = MergeTree ORDER BY seed AS
WITH
  toDateTime('2030-10-15 12:30:00', 'Europe/Moscow') AS new_search,
  toDateTime('2030-10-14 17:10:00', 'Europe/Moscow') AS new_ads,
  toDateTime('2030-10-15 09:00:00', 'Europe/Moscow') AS new_prices,
  toUInt32(16600 * weekday(day) * (0.97 + 0.06 * roll(toUInt32(day), 301))) AS people
SELECT
  day,
  toUInt32(day - toDate('2030-10-01')) * 100000 + i AS seed,
  -- Каждый пятый бывал здесь раньше и вошёл: номер гостя у него один на все дни, и телефон или компьютер тоже один.
  roll(seed, 302) < 0.2 AS saved,
  if(saved, 1 + toUInt32(roll(seed, 303) * 48000), 0) AS guest_id,
  if(saved, 7000000 + guest_id * 3, 9000000 + seed) AS browser_id,
  if(roll(browser_id, 304) < 0.44, 'телефон', 'компьютер') AS device,
  moment(day, seed) AS came_at,
  ['поиск', 'реклама', 'прямой', 'соцсети'][choose([45, 16, 32, 7], roll(seed, 305))] AS source,
  ['Сочи', 'Казань', 'Калининград', 'Псков', 'Тверь'][choose([34, 27, 21, 10, 8], roll(seed, 306))] AS city,
  came_at >= new_search AS after,
  -- Двенадцать из ста приходят сразу на страницу квартиры: по ссылке, из рекламы или из закладок.
  roll(seed, 307) < if(source = 'реклама', 0.3, 0.085) AS direct,
  0 AS extra
FROM (SELECT toDate('2030-10-01') + number AS day FROM numbers(23))
ARRAY JOIN range(people) AS i;

-- Мир, где новая реклама привела случайных людей: они открывают одну квартиру и уходят.
INSERT INTO raw_people
SELECT day, 50000000 + seed, 0, 0, 90000000 + seed, device, came_at, 'реклама', city, after, 1, 1
FROM raw_people WHERE {world:String} = 'ads' AND after AND roll(seed, 308) < 0.19;

-- Что человек сделал. Карточка — строчка поиска: на каждой странице их двадцать.
CREATE TABLE raw_acts ENGINE = MergeTree ORDER BY seed AS
SELECT
  *,
  extra OR direct OR roll(seed, 310) < 0.56 AS opened,
  -- Сколько квартир открыл по-настоящему.
  if(opened, if(extra, 1, 1 + toUInt32(-ln(1 - roll(seed, 311)) * 1.9)), 0) AS really,
  opened AND NOT extra AND roll(seed, 312) < 0.33 * if({world:String} = 'prices' AND after, 0.76, 1) AS form,
  -- Мир, где новый вход на компьютере пускает не всех: форму гость открыл, а забронировать не смог. Вход поменяли 14 октября в 13:40.
  form AND roll(seed, 313) < 0.56 AND NOT ({world:String} = 'login' AND came_at >= toDateTime('2030-10-14 13:40:00', 'Europe/Moscow') AND device = 'компьютер' AND roll(seed, 340) < 0.3) AS booked,
  -- Новая страница поиска на компьютере: квартира, на которой мышь задержалась, уже запрошена.
  {world:String} = 'truth' AND after AND device = 'компьютер' AND NOT direct AS ahead,
  if(ahead AND roll(seed, 314) < 0.72, 1 + toUInt32(-ln(1 - roll(seed, 315)) * 3.2), 0) AS passed
FROM raw_people;

-- Что пришло на сервер о квартирах. early — браузер попросил заранее, когда мышь задержалась на карточке. shown — страницу увидели:
-- если квартира уже запрошена, открывает её браузер из своей памяти, и второй раз на сервер не идёт.
CREATE TABLE raw_views ENGINE = MergeTree ORDER BY (seed, n) AS
SELECT
  seed, browser_id, guest_id, device, came_at, direct, after, n, early, shown,
  -- Мышь идёт по карточкам за секунды, а прочитанную квартиру сменяют через десятки секунд и минуты. Немногие открывают несколько
  -- вкладок подряд, не читая.
  if(NOT before_shown OR roll(seed, 450 + n) < 0.07, toUInt32(1 + pow(roll(seed, 400 + n), 2) * 8), toUInt32(14 + pow(roll(seed, 400 + n), 2) * 260)) AS pause,
  1 + toUInt32(pow(roll(seed, 500 + n), 1.6) * 8900) AS flat
FROM
(
  SELECT *, n, ahead AS early,
    -- Какие из карточек человек открыл, решает случай: между двумя открытыми мышь проходит мимо других.
    arraySlice(arraySort(x -> roll(seed, 600 + x), range(least(really + passed, 40))), 1, really) AS chosen,
    has(chosen, n) AS shown, n = 0 OR has(chosen, n - 1) AS before_shown
  FROM raw_acts ARRAY JOIN range(least(really + passed, 40)) AS n
  WHERE opened OR passed > 0
);

CREATE TABLE events (time DateTime, event LowCardinality(String), browser_id UInt64, guest_id UInt64, device LowCardinality(String), details String)
ENGINE = MergeTree ORDER BY (browser_id, time) AS
SELECT came_at, 'search', browser_id, guest_id, device, city FROM raw_acts WHERE NOT direct;

CREATE TABLE raw_times ENGINE = MergeTree ORDER BY (seed, n) AS
SELECT *, came_at + toUInt32(if(direct, 0, 4 + roll(seed, 320) * 25)) + sum(pause) OVER (PARTITION BY seed ORDER BY n) AS at FROM raw_views;

INSERT INTO events SELECT at, 'view', browser_id, guest_id, device, toString(flat) FROM raw_times;
INSERT INTO events
SELECT t.last + 20 + toUInt32(roll(a.seed, 330) * 200), 'form', a.browser_id, a.guest_id, a.device, ''
FROM raw_acts AS a JOIN (SELECT seed, max(at) AS last FROM raw_times GROUP BY seed) AS t ON t.seed = a.seed WHERE a.form;
CREATE TABLE raw_booked ENGINE = MergeTree ORDER BY seed AS
SELECT a.seed AS seed, a.browser_id AS browser_id, a.guest_id AS guest_id, a.device AS device, a.after AS after, a.source AS source, a.city AS city,
  t.last + 260 + toUInt32(roll(a.seed, 331) * 400) AS at
FROM raw_acts AS a JOIN (SELECT seed, max(at) AS last FROM raw_times GROUP BY seed) AS t ON t.seed = a.seed WHERE a.booked;
INSERT INTO events SELECT at, 'booking', browser_id, guest_id, device, '' FROM raw_booked;

-- Брони лежат отдельно и от событий не зависят.
CREATE TABLE bookings (id UInt32, created_at DateTime, browser_id UInt64, device LowCardinality(String), city LowCardinality(String), status LowCardinality(String), is_test UInt8)
ENGINE = MergeTree ORDER BY id AS
SELECT toUInt32(2531000 + row_number() OVER (ORDER BY at, seed)), at, browser_id, device, city, if(roll(seed, 341) < 0.07, 'cancelled', 'confirmed'), 0 FROM raw_booked;

-- Откуда человек пришёл в этот день.
CREATE TABLE visits (day Date, browser_id UInt64, source LowCardinality(String)) ENGINE = MergeTree ORDER BY (day, browser_id) AS
SELECT day, browser_id, any(source) FROM raw_people GROUP BY day, browser_id;

-- Роботы. Обычные называют себя и отсеиваются; в мире, где виноват чужой обход, к ним прибавились те, кто притворяется людьми.
CREATE TABLE raw_bots ENGINE = MergeTree ORDER BY n AS
SELECT number AS n, toDate('2030-10-01') + number % 23 AS day, moment(toDate('2030-10-01') + number % 23, 800000 + number) AS at, 1 AS honest, 60 AS pages
FROM numbers(23 * 22) WHERE roll(number, 354) < 0.65;
INSERT INTO raw_bots SELECT 100000 + number, toDate('2030-10-15') + number % 9, toDateTime(toDate('2030-10-15') + number % 9, 'Europe/Moscow') + toUInt32(roll(number, 351) * 86000), 0, 1 + number % 3
FROM numbers(if({world:String} = 'parser', 9 * 3000, 0));
INSERT INTO events SELECT at + k * 3 + toUInt32(roll(n * 100 + k, 352) * 2), 'view', 80000000 + n, 0, 'компьютер', toString(1 + toUInt32(roll(n * 100 + k, 353) * 8900))
FROM raw_bots ARRAY JOIN range(pages) AS k;

CREATE TABLE browsers (browser_id UInt64, user_agent String) ENGINE = MergeTree ORDER BY browser_id AS
SELECT browser_id, if(any(device) = 'телефон', 'Mozilla/5.0 (Linux; Android 16) Chrome', 'Mozilla/5.0 (Windows NT 10.0) Chrome') FROM raw_people GROUP BY browser_id;
INSERT INTO browsers SELECT 80000000 + n, if(honest, ['Mozilla/5.0 HeadlessChrome/158.0', 'PriceWatchBot/2.4', 'SiteCheckBot/1.1'][1 + n % 3], 'Mozilla/5.0 (Windows NT 10.0) Chrome') FROM raw_bots;

-- Журнал сервера: что просил браузер. То, что просит заранее, он сам помечает заголовком Sec-Purpose. Цену на даты спрашивает уже
-- сама страница квартиры, когда её показали.
CREATE TABLE requests (time DateTime, browser_id UInt64, method LowCardinality(String), path String, sec_purpose LowCardinality(String), status UInt16)
ENGINE = MergeTree ORDER BY (browser_id, time) AS
SELECT came_at, browser_id, 'GET', concat('/search?city=', city), '', 200 FROM raw_acts WHERE NOT direct;
INSERT INTO requests SELECT at, browser_id, 'GET', concat('/flats/', toString(flat)), if(early, 'prefetch', ''), 200 FROM raw_times;
INSERT INTO requests SELECT at + 1, browser_id, 'GET', concat('/flats/', toString(flat), '/quote?nights=', toString(1 + toUInt32(roll(seed, 360) * 6))), '', 200 FROM raw_times
-- Изредка вкладку закрывают раньше, чем страница успела спросить цену.
WHERE shown AND roll(seed, 700 + n) >= 0.012;
INSERT INTO requests SELECT time, browser_id, if(event = 'form', 'GET', 'POST'), if(event = 'form', '/book', '/bookings'), '', if(event = 'form', 200, 201) FROM events WHERE event IN ('form', 'booking');

DROP TABLE raw_bots; DROP TABLE raw_booked; DROP TABLE raw_times; DROP TABLE raw_views; DROP TABLE raw_acts; DROP TABLE raw_people;
