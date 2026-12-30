WITH seen AS (
  SELECT booking_id, count() AS times
  FROM section_events
  WHERE name = 'company_booking_created'
    AND sent_by = 'браузер'
  GROUP BY booking_id
)
SELECT
  b.id,
  if(seen.times = 0, 'потеряна', 'повтор') AS problem
FROM bookings AS b
LEFT JOIN seen ON seen.booking_id = b.id
WHERE b.company_id > 0
  AND toDate(b.created_at, 'Europe/Moscow')
    BETWEEN '2030-03-06' AND '2030-03-12'
  AND seen.times <> 1;
