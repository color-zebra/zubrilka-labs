SELECT title, price_per_night
FROM apartments
WHERE title ILIKE 'студия%'
ORDER BY price_per_night;
