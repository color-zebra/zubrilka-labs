-- Сколько человек в этот день открыли хотя бы одну квартиру и сколько из них забронировали
WITH robots AS (SELECT browser_id FROM browsers WHERE match(user_agent, 'Headless|Bot'))
SELECT day, countIf(viewed) AS viewers, countIf(viewed AND booked) AS bookers, round(100 * bookers / viewers, 1) AS percent
FROM (
  SELECT toDate(time, 'Europe/Moscow') AS day, browser_id, max(event = 'view') AS viewed, max(event = 'booking') AS booked
  FROM events WHERE browser_id NOT IN (SELECT browser_id FROM robots) GROUP BY day, browser_id
)
GROUP BY day
HAVING day < '2030-10-24'
ORDER BY day;
