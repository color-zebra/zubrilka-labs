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
  )
SELECT
  r.phone,
  s.version,
  count() AS people,
  round(100 * countIf(b.visitor > 0) / people, 1) AS percent
FROM shown AS s
JOIN browsers AS r ON r.visitor_id = s.visitor_id
LEFT JOIN booked AS b
  ON b.visitor = s.visitor_id AND b.day = s.day
GROUP BY r.phone, s.version;
