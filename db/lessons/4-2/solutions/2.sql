WITH real AS (
  SELECT id, created_at
  FROM bookings
  WHERE company_id = 0
    AND status <> 'cancelled'
    AND is_test = 0
)
SELECT
  toDate(r.created_at, 'Europe/Moscow') AS day,
  count() AS in_base,
  countIf(c.booking_id > 0) AS in_counter,
  round(100 * in_counter / in_base, 1) AS percent
FROM real AS r
LEFT JOIN counter_bookings AS c ON c.booking_id = r.id
WHERE day BETWEEN '2030-03-04' AND '2030-03-10'
GROUP BY day
ORDER BY day;
