-- Брони по счётчику: по дням, когда страница отправила запись
SELECT toDate(at, 'Europe/Moscow') AS day, count() AS bookings
FROM counter_bookings
WHERE at < toDateTime('2030-07-11 00:00:00', 'Europe/Moscow')
GROUP BY day
ORDER BY day;
