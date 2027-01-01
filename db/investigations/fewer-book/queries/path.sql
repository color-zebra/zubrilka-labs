-- Путь гостя: сколько человек дошли до каждого шага, неделя 7–13 октября и неделя 16–22 октября
WITH robots AS (SELECT browser_id FROM browsers WHERE match(user_agent, 'Headless|Bot'))
SELECT week, countIf(s) AS searched, countIf(v) AS viewed, countIf(f) AS form, countIf(b) AS booked
FROM (
  SELECT toDate(time, 'Europe/Moscow') AS day, if(day < '2030-10-15', 'до', 'после') AS week, browser_id,
    max(event = 'search') AS s, max(event = 'view') AS v, max(event = 'form') AS f, max(event = 'booking') AS b
  FROM events
  WHERE browser_id NOT IN (SELECT browser_id FROM robots) AND (day BETWEEN '2030-10-07' AND '2030-10-13' OR day BETWEEN '2030-10-16' AND '2030-10-22')
  GROUP BY day, browser_id
)
GROUP BY week
ORDER BY week;
