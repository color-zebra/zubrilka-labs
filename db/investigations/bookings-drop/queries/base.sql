-- Оплаченные брони в базе по дням, без отменённых и тестовых
SELECT toDate(created_at, 'Europe/Moscow') AS day, count() AS bookings
FROM bookings
WHERE company_id = 0 AND status <> 'cancelled' AND is_test = 0 AND id IN (SELECT booking_id FROM payments)
GROUP BY day
ORDER BY day;
