WITH
  shown AS (
    SELECT
      visitor_id,
      version,
      toDate(min(at), 'Europe/Moscow') AS day
    FROM experiments
    WHERE test = 'форма, запуск 2'
    GROUP BY visitor_id, version
  ),
  booked AS (
    SELECT DISTINCT
      visitor,
      toDate(at, 'Europe/Moscow') AS day
    FROM events
    WHERE kind = 'booking' AND at >= '2030-03-10 21:00:00'
  ),
  parts AS (
    SELECT
      s.version AS version,
      count() AS people,
      countIf(b.visitor > 0) / people AS part
    FROM shown AS s
    LEFT JOIN booked AS b
      ON b.visitor = s.visitor_id AND b.day = s.day
    GROUP BY s.version
  ),
  result AS (
    SELECT
      maxIf(part, version = 'старая') AS old,
      maxIf(part, version = 'новая') AS new,
      1.96 * sqrt(sum(part * (1 - part) / people))
        AS margin
    FROM parts
  )
SELECT
  round(100 * old, 1) AS was,
  round(100 * new, 1) AS now,
  round(100 * (new - old), 1) AS plus,
  round(100 * (new - old - margin), 1) AS low,
  round(100 * (new - old + margin), 1) AS high
FROM result;
