-- То же по устройствам: неделя 7–13 октября и неделя 16–22 октября
WITH robots AS (SELECT browser_id FROM browsers WHERE match(user_agent, 'Headless|Bot'))
SELECT device, week, countIf(viewed) AS viewers, countIf(viewed AND booked) AS bookers, round(100 * bookers / viewers, 1) AS percent
FROM (
  SELECT toDate(time, 'Europe/Moscow') AS day, if(day < '2030-10-15', 'до', 'после') AS week, browser_id, any(device) AS device,
    max(event = 'view') AS viewed, max(event = 'booking') AS booked
  FROM events
  WHERE browser_id NOT IN (SELECT browser_id FROM robots) AND (day BETWEEN '2030-10-07' AND '2030-10-13' OR day BETWEEN '2030-10-16' AND '2030-10-22')
  GROUP BY day, browser_id
)
GROUP BY device, week
ORDER BY device, week;
