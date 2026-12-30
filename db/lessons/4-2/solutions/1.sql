SELECT count() AS bookings
FROM bookings
WHERE company_id = 0
  AND toDate(created_at, 'Europe/Moscow')
    BETWEEN '2030-03-04' AND '2030-03-10'
  AND status <> 'cancelled'
  AND is_test = 0;
