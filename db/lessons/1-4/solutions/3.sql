SELECT a.id, a.title
FROM apartments AS a
LEFT JOIN bookings AS b
  ON b.apartment_id = a.id
 AND b.status <> 'cancelled'
 AND b.check_in
     BETWEEN '2026-08-01' AND '2026-08-31'
WHERE a.published_on IS NOT NULL
  AND b.id IS NULL;
