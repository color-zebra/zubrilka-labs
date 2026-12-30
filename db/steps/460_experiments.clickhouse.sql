-- Показы и нажатия в трёх тестах: новая форма на телефоне (два запуска) и подборка «Вам понравится».
-- Группу решает номер браузера: чётный видит прежнюю версию, нечётный — новую.
CREATE TABLE experiments (
  test LowCardinality(String),
  version LowCardinality(String),
  visitor_id UInt32,
  at DateTime,
  kind LowCardinality(String)
)
ENGINE = MergeTree
ORDER BY (test, visitor_id, at);

-- В первом запуске показ писал скрипт уже после загрузки: кто не дождался, не записан. Во втором показ пишет сервер.
INSERT INTO experiments
SELECT test, if(grp = 1, 'новая', 'старая'), visitor, opened + if(test = 'форма, запуск 1', 2 + 3 * grp, 0) + again * (60 + h % 60), 'показ'
FROM raw_phone
ARRAY JOIN range(1 + (h % 7 = 0)) AS again
WHERE test <> '' AND NOT lost;

INSERT INTO experiments
SELECT 'подборка', if(s.grp = 1, 'с подборкой', 'без подборки'), s.visitor, if(b.id > 0, b.came, s.came) + again * 40,
  if(again = 0, 'показ', 'нажатие')
FROM raw_suggest AS s
LEFT JOIN raw_suggest_bookings AS b ON b.week = s.week AND b.visitor = s.visitor
ARRAY JOIN range(1 + s.clicked * (1 + (s.h % 5 = 0))) AS again;

-- Тысяча пробных тестов, где обе группы видели одну и ту же форму: 14 дней, шанс брони у всех 52 из ста.
CREATE TABLE aa_days (test UInt16, day UInt8, version Enum8('А' = 1, 'Б' = 2), people UInt16, booked UInt16)
ENGINE = MergeTree ORDER BY (test, version, day) AS
SELECT 1 + intDiv(number, 28 * 780) AS test, 1 + intDiv(number, 780) % 14 AS day, 1 + intDiv(number, 14 * 780) % 2 AS version,
  count() AS people, countIf(sipHash64(number, 60) % 100 < 52) AS booked
FROM numbers(1000 * 28 * 780)
GROUP BY test, day, version;

-- Что известно о браузере: первый визит, возраст телефона, как назвал себя. Здесь те, кто заходил после 25 февраля.
CREATE TABLE browsers (
  visitor_id UInt32,
  first_seen DateTime,
  phone LowCardinality(String),
  agent LowCardinality(String)
)
ENGINE = MergeTree
ORDER BY visitor_id;

INSERT INTO browsers
SELECT visitor AS id, min(at), multiIf(anyLast(device) <> 'телефон', '', id IN (SELECT visitor FROM raw_phone WHERE old), 'старый', 'обычный'), 'Mozilla/5.0'
FROM events
WHERE visitor >= 20000000
GROUP BY visitor
HAVING max(at) >= '2030-02-24 21:00:00';

INSERT INTO browsers
SELECT visitor_id, min(occurred_at), if(any(device) = 'телефон', 'обычный', ''),
  multiIf(visitor_id = 31000001, 'KluchCheck/1.0', visitor_id IN (SELECT visitor_id FROM raw_robots), 'SearchBot/2.1', 'Mozilla/5.0')
FROM section_events
GROUP BY visitor_id;
