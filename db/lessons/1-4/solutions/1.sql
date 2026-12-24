SELECT b.id, a.title, g.name, b.check_in
FROM bookings AS b
JOIN apartments AS a ON a.id = b.apartment_id
JOIN guests AS g     ON g.id = b.guest_id
ORDER BY b.check_in, b.id;
