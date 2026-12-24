SELECT hour,
  round(100 * slow / requests, 2) AS share
FROM hourly_metrics
WHERE route = 'главная'
  AND slow > requests * 0.01
ORDER BY hour
LIMIT 1;
