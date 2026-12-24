SELECT a.title,
       g1.name AS first_guest,
       g2.name AS second_guest
FROM bookings AS b1
JOIN bookings AS b2
  ON b2.apartment_id = b1.apartment_id
 AND b1.id < b2.id
 AND b1.check_in < b2.check_out
 AND b2.check_in < b1.check_out
JOIN apartments AS a ON a.id = b1.apartment_id
JOIN guests AS g1    ON g1.id = b1.guest_id
JOIN guests AS g2    ON g2.id = b2.guest_id
WHERE b1.status <> 'cancelled'
  AND b2.status <> 'cancelled';
