SELECT a.apartment_id, a.id AS first, b.id AS second
FROM bookings AS a
JOIN bookings AS b
  ON b.apartment_id = a.apartment_id
 AND a.id < b.id
 AND a.check_in < b.check_out
 AND b.check_in < a.check_out
WHERE a.status <> 'cancelled'
  AND b.status <> 'cancelled'
  AND a.check_out > '2029-09-10'
  AND b.check_out > '2029-09-10'
ORDER BY a.apartment_id, a.id, b.id;
