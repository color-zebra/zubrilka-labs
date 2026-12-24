INSERT INTO bookings
  (apartment_id, guest_id, check_in, check_out,
   price_per_night, status)
SELECT a.id, g.id, s.check_in, s.check_out,
       s.price_per_night, 'confirmed'
FROM agency_sheet AS s
JOIN cities AS c ON c.name = s.city
JOIN apartments AS a
  ON a.city_id = c.id
 AND a.address = s.address
JOIN guests AS g ON g.email = s.guest_email;
