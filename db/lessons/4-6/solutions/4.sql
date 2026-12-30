WITH
  shown AS (
    SELECT
      visitor_id,
      version,
      toDate(min(at), 'Europe/Moscow') AS day
    FROM experiments
    WHERE test = 'подборка'
    GROUP BY visitor_id, version
  ),
  booked AS (
    SELECT
      visitor,
      max(toDate(at, 'Europe/Moscow')) AS day
    FROM events
    WHERE kind = 'booking'
      AND toDate(at, 'Europe/Moscow')
        BETWEEN '2030-02-25' AND '2030-03-17'
    GROUP BY visitor
  ),
  parts AS (
    SELECT
      s.version AS version,
      count() AS people,
      countIf(b.visitor > 0 AND b.day >= s.day) / people
        AS part
    FROM shown AS s
    LEFT JOIN booked AS b ON b.visitor = s.visitor_id
    GROUP BY s.version
  ),
  result AS (
    SELECT
      maxIf(part, version = 'без подборки') AS before,
      maxIf(part, version = 'с подборкой') AS after,
      1.96 * sqrt(sum(part * (1 - part) / people))
        AS margin
    FROM parts
  )
SELECT
  round(100 * before, 1) AS was,
  round(100 * after, 1) AS now,
  round(100 * (after - before), 1) AS plus,
  round(100 * (after - before - margin), 1) AS low,
  round(100 * (after - before + margin), 1) AS high
FROM result;
