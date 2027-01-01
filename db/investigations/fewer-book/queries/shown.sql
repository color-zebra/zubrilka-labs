-- Сколько человек открыли квартиру по отчёту и у скольких её страница хоть раз спросила цену на даты
WITH
  robots AS (SELECT browser_id FROM browsers WHERE match(user_agent, 'Headless|Bot')),
  quoted AS (SELECT DISTINCT toDate(time, 'Europe/Moscow') AS day, browser_id FROM requests WHERE path LIKE '%/quote%')
SELECT week, count() AS viewers, countIf(seen) AS shown, countIf(seen AND booked) AS bookers, round(100 * bookers / shown, 1) AS percent
FROM (
  SELECT toDate(time, 'Europe/Moscow') AS day, if(day < '2030-10-15', 'до', 'после') AS week, browser_id,
    max(event = 'booking') AS booked, (day, browser_id) IN (SELECT day, browser_id FROM quoted) AS seen
  FROM events
  WHERE browser_id NOT IN (SELECT browser_id FROM robots) AND (day BETWEEN '2030-10-07' AND '2030-10-13' OR day BETWEEN '2030-10-16' AND '2030-10-22')
  GROUP BY day, browser_id
  HAVING max(event = 'view')
)
GROUP BY week
ORDER BY week;
