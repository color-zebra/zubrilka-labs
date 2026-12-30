-- Сколько броней из ста увидел счётчик: по устройствам, в три дня
SELECT
  b.device,
  round(100 * countIf(c.booking_id > 0 AND day = '2030-07-03') / countIf(day = '2030-07-03'), 1) AS july_3,
  round(100 * countIf(c.booking_id > 0 AND day = '2030-07-08') / countIf(day = '2030-07-08'), 1) AS july_8,
  round(100 * countIf(c.booking_id > 0 AND day = '2030-07-10') / countIf(day = '2030-07-10'), 1) AS july_10,
  countIf(day = '2030-07-10') AS bookings_10
FROM (
  SELECT id, device, toDate(created_at, 'Europe/Moscow') AS day
  FROM bookings
  WHERE company_id = 0 AND status <> 'cancelled' AND is_test = 0
) AS b
LEFT JOIN counter_bookings AS c ON c.booking_id = b.id
GROUP BY b.device
ORDER BY b.device;
