SELECT city, title, price_per_night
FROM apartments
WHERE city IN ('Казань', 'Калининград')
  AND price_per_night <= 4000;
