-- Брони в базе по дням, без тестовых
SELECT toDate(created_at, 'Europe/Moscow') AS day, count() AS bookings
FROM bookings WHERE is_test = 0
GROUP BY day
HAVING day < '2030-10-24'
ORDER BY day;
