SELECT d.day::date AS day, a.id AS apt,
       b.id AS booking
FROM generate_series(
       '2026-08-01'::date, '2026-08-31'::date,
       interval '1 day') AS d(day)
CROSS JOIN apartments AS a
LEFT JOIN bookings AS b
  ON b.apartment_id = a.id
 AND b.status <> 'cancelled'
 AND d.day >= b.check_in
 AND d.day < b.check_out
WHERE a.published_on IS NOT NULL;
