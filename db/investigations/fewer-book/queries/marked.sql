-- Кого отчёт отсеял как роботов
WITH robots AS (SELECT browser_id FROM browsers WHERE match(user_agent, 'Headless|Bot'))
SELECT if(toDate(time, 'Europe/Moscow') < '2030-10-15', 'до', 'после') AS week, uniqExact(browser_id) AS robots, countIf(event = 'booking') AS bookings
FROM events
WHERE browser_id IN (SELECT browser_id FROM robots)
  AND (toDate(time, 'Europe/Moscow') BETWEEN '2030-10-07' AND '2030-10-13' OR toDate(time, 'Europe/Moscow') BETWEEN '2030-10-16' AND '2030-10-22')
GROUP BY week
ORDER BY week;
