-- Замеры сервера за четыре недели: время ответа каждого запроса. В пятницу 7 сентября вечером вышла версия с отзывами на главной,
-- в понедельник 10-го в десять утра была авария.
CREATE TABLE request_metrics (
  at DateTime,
  server LowCardinality(String),
  route LowCardinality(String),
  ms UInt32
)
ENGINE = MergeTree
ORDER BY (route, server, at);

INSERT INTO request_metrics
SELECT at, server, route,
  toUInt32(multiIf(
    broken, base * (4 + h2 % 30),
    slow_release AND h2 % 100 < 6, 700 + h2 % 900,
    h2 % 1000 < 4, 300 + h2 % 400,
    base * (0.6 + (h2 % 100) / 100))) AS ms
FROM (
  SELECT
    toDateTime('2029-08-13 00:00:00') + intDiv(number, 2) AS at,
    ['s1', 's2', 's3', 's4'][1 + h % 4] AS server,
    ['главная', 'поиск', 'квартира', 'календарь', 'кабинет'][multiIf(intDiv(h, 10) % 100 < 20, 1, intDiv(h, 10) % 100 < 50, 2,
      intDiv(h, 10) % 100 < 80, 3, intDiv(h, 10) % 100 < 95, 4, 5)] AS route,
    transform(route, ['главная', 'поиск', 'квартира', 'календарь', 'кабинет'], [18, 40, 12, 8, 60], 20) AS base,
    at >= '2029-09-10 07:00:00' AND at < '2029-09-10 08:20:00' AS broken,
    route = 'главная' AND at >= '2029-09-07 16:00:00' AND at < '2029-09-10 08:20:00' AS slow_release,
    sipHash64(number, 5) AS h, sipHash64(number, 6) AS h2
  FROM numbers(4900000)
);

OPTIMIZE TABLE request_metrics FINAL;
