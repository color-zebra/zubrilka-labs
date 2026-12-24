SELECT title, price_per_night, area
FROM apartments
ORDER BY price_per_night / area DESC
LIMIT 3;
