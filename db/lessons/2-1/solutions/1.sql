SELECT a.title, b.check_in, b.check_out, b.status
FROM bookings AS b
JOIN apartments AS a ON a.id = b.apartment_id
WHERE b.guest_id = 208205
ORDER BY b.check_in DESC;
