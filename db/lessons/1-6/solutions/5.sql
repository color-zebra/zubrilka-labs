SELECT a.title,
       COALESCE(s.price_per_night,
                a.price_per_night) AS price
FROM apartments AS a
JOIN cities AS c ON c.id = a.city_id
LEFT JOIN season_prices AS s
  ON s.apartment_id = a.id
 AND '2026-08-31'
     BETWEEN s.starts_on AND s.ends_on
WHERE c.name = 'Сочи';
