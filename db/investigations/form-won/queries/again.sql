-- Тот же отчёт, но робот — только тот, кто сам так назвался
SELECT
  variant,
  uniqExact(e.browser_id) AS people,
  uniqExactIf(e.browser_id, e.browser_id IN (SELECT browser_id FROM events WHERE event = 'booking')) AS bookings,
  round(100 * bookings / people, 1) AS percent
FROM experiments AS e
LEFT JOIN browsers AS b ON b.browser_id = e.browser_id
WHERE NOT (user_agent LIKE '%Bot%' OR user_agent LIKE '%Headless%')
GROUP BY variant
ORDER BY variant DESC;
