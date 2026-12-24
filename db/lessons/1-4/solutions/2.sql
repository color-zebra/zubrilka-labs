SELECT a.id, a.title
FROM apartments a
LEFT JOIN bookings b ON b.apartment_id = a.id
WHERE b.id IS NULL;
