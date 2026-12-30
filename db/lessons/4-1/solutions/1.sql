WITH base AS (
  SELECT count() AS bookings
  FROM bookings
  WHERE company_id > 0
    AND toDate(created_at, 'Europe/Moscow')
      BETWEEN '2030-03-06' AND '2030-03-12'
)
SELECT
  (SELECT bookings FROM base) AS in_base,
  count() AS events,
  uniqExact(booking_id) AS with_event
FROM section_events
WHERE name = 'company_booking_created'
  AND sent_by = 'браузер';
