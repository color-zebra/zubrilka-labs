-- Куда делись брони по устройствам: из ста броней — сколько увидел счётчик и сколько пропало по каждой причине. В улики не входит,
-- нужен для пояснений
SELECT
  b.device,
  toDate(b.created_at, 'Europe/Moscow') AS day,
  count() AS in_base,
  countIf(c.booking_id = 0 AND p.consent = 0) AS refused,
  countIf(c.booking_id = 0 AND p.consent = 1 AND p.counter_loaded = 0) AS blocked,
  countIf(c.booking_id = 0 AND p.consent = 1 AND p.counter_loaded = 1) AS other
FROM bookings AS b
JOIN booking_pages AS p ON p.booking_id = b.id
LEFT JOIN counter_bookings AS c ON c.booking_id = b.id
WHERE b.company_id = 0 AND b.status <> 'cancelled' AND b.is_test = 0
  AND day IN ('2030-07-03', '2030-07-08', '2030-07-10')
GROUP BY b.device, day
ORDER BY b.device, day;
