SELECT
  b.device,
  count() AS in_base,
  countIf(c.booking_id > 0) AS seen,
  countIf(p.consent = 1 AND p.counter_loaded = 0)
    AS blocked,
  countIf(p.consent = 0) AS refused,
  countIf(p.consent = 1 AND p.counter_loaded = 1
    AND c.booking_id = 0) AS closed
FROM bookings AS b
JOIN booking_pages AS p ON p.booking_id = b.id
LEFT JOIN counter_bookings AS c ON c.booking_id = b.id
WHERE b.company_id = 0
  AND b.status <> 'cancelled'
  AND b.is_test = 0
  AND toDate(b.created_at, 'Europe/Moscow')
    BETWEEN '2030-03-04' AND '2030-03-10'
GROUP BY b.device;
