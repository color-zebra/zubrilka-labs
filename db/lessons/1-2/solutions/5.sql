UPDATE apartments
SET price_per_night = 3200
WHERE id = 1
RETURNING id, title, price_per_night;
