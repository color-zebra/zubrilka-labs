SELECT title, published_on
FROM apartments
WHERE published_on
  BETWEEN '2026-05-01' AND '2026-05-10'
ORDER BY published_on DESC;
