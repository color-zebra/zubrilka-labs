-- Счётчик посещений и реклама, с 4 марта 2030 года.
-- booking_pages — что сервер знал о странице в миг брони: согласен ли человек на куки, загрузился ли проверочный файл счётчика,
-- какая рекламная метка была в адресе.
CREATE TABLE raw_ads ENGINE = MergeTree ORDER BY id AS
SELECT id, guest, created_at, reason, kind, sipHash64(id, 51) AS h,
  toDate(created_at, 'Europe/Moscow') <= '2030-03-10' AS week,
  if(counted, row_number() OVER (PARTITION BY counted ORDER BY h, id), 0) AS place,
  -- Неделя 4–10 марта: 1680 с меткой vk, 45 с VK, у 30 метка потерялась на перенаправлении, ещё 595 пришли сами через несколько дней
  -- после нажатия. У 300 нажатие было слишком давно, у 200 — уже после брони.
  multiIf(
    week, multiIf(place = 0, '', place <= 1680, 'vk', place <= 1725, 'VK', place <= 1755, 'потеряна', place <= 2350, 'раньше', place <= 2650, 'давно', place <= 2850, 'после', ''),
    multiIf(h % 100 < 12 AND reason <> 'отказ', 'vk', h % 100 < 16, 'раньше', '')) AS click
FROM raw_numbered
WHERE created_at >= '2030-03-03 21:00:00' AND company_id = 0 AND kind NOT IN ('тест', 'компания');

CREATE TABLE booking_pages (booking_id UInt32, consent UInt8, counter_loaded UInt8, utm_source LowCardinality(String))
ENGINE = MergeTree ORDER BY booking_id AS
SELECT r.id, r.reason <> 'отказ',
  NOT (r.reason = 'блокировщик' OR (r.reason = 'отказ' AND sipHash64(r.id, 52) % 4 = 0)),
  if(a.click IN ('vk', 'VK'), a.click, '')
FROM raw_numbered AS r
LEFT JOIN raw_ads AS a ON a.id = r.id
WHERE r.created_at >= '2030-03-03 21:00:00' AND r.company_id = 0 AND r.kind <> 'тест';

CREATE TABLE counter_bookings (booking_id UInt32, at DateTime)
ENGINE = MergeTree ORDER BY booking_id AS
SELECT id, created_at FROM raw_numbered
WHERE created_at >= '2030-03-03 21:00:00' AND company_id = 0 AND kind <> 'тест' AND now = 'confirmed' AND reason = '';

CREATE TABLE ad_clicks (guest_id UInt32, at DateTime, campaign LowCardinality(String))
ENGINE = MergeTree ORDER BY (guest_id, at);

INSERT INTO ad_clicks
SELECT guest, created_at + multiIf(
    click IN ('vk', 'VK', 'потеряна'), -toInt32(600 + intDiv(h, 1000) % 2400),
    click = 'раньше', -toInt32(86400 + intDiv(h, 1000) % 2400000),
    click = 'давно', -toInt32(2680000 + intDiv(h, 1000) % 200000),
    toInt32(3600 + intDiv(h, 1000) % 80000)), 'март'
FROM raw_ads WHERE click <> '';

-- Нажимали на рекламу и дважды, и трижды.
INSERT INTO ad_clicks
SELECT guest, created_at - 90000 - intDiv(h, 7) % 1500000, 'март'
FROM raw_ads
ARRAY JOIN range(1 + h % 2) AS i
WHERE click IN ('vk', 'VK', 'потеряна', 'раньше') AND intDiv(h, 100) % 5 = 0;

-- Большинство нажавших ничего не забронировали.
INSERT INTO ad_clicks
SELECT 1 + (number * 7919) % 400000, toDateTime('2030-02-01 06:00:00', 'UTC') + sipHash64(number, 53) % 5000000, 'март'
FROM numbers(364000, 24000);
