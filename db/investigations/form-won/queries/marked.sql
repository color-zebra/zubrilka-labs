-- Кого отчёт счёл роботом: видели форму и сделали пять событий за одну минуту
WITH robots AS (
  SELECT browser_id FROM events GROUP BY browser_id, toStartOfMinute(time) HAVING count() >= 5
)
SELECT
  variant,
  uniqExact(e.browser_id) AS marked,
  uniqExactIf(e.browser_id, user_agent LIKE '%Bot%' OR user_agent LIKE '%Headless%') AS named_robot,
  uniqExactIf(e.browser_id, e.browser_id IN (SELECT browser_id FROM events WHERE event = 'booking')) AS booked
FROM experiments AS e
LEFT JOIN browsers AS b ON b.browser_id = e.browser_id
WHERE e.browser_id IN (SELECT browser_id FROM robots)
GROUP BY variant
ORDER BY variant DESC;
