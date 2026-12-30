WITH opened AS (
  SELECT DISTINCT visitor
  FROM events
  WHERE kind = 'form'
    AND device = 'телефон'
    AND toDate(at, 'Europe/Moscow')
      BETWEEN '2030-03-04' AND '2030-03-10'
)
SELECT
  if(o.visitor % 2 = 1, 'новая', 'старая') AS version,
  b.phone,
  count() AS people
FROM opened AS o
JOIN browsers AS b ON b.visitor_id = o.visitor
WHERE o.visitor NOT IN (
  SELECT visitor_id
  FROM experiments
  WHERE test = 'форма, запуск 1'
)
GROUP BY version, b.phone;
