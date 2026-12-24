SELECT b.id, a.title, g.name, b.check_in
FROM bookings b
JOIN apartments a ON a.id = b.apartment_id
JOIN guests g ON g.id = b.guest_id
ORDER BY b.check_in, b.id;
