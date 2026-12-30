-- Вторник, 9 июля: сколько броней из ста увидел счётчик, по часу брони, с восьми утра
SELECT
  toHour(b.created_at, 'Europe/Moscow') AS hour,
  count() AS in_base,
  round(100 * countIf(c.booking_id > 0) / in_base) AS percent
FROM bookings AS b
LEFT JOIN counter_bookings AS c ON c.booking_id = b.id
WHERE b.company_id = 0 AND b.status <> 'cancelled' AND b.is_test = 0
  AND toDate(b.created_at, 'Europe/Moscow') = '2030-07-09' AND hour >= 8
GROUP BY hour
ORDER BY hour;
