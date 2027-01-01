-- Откуда пришли те, кто открыл квартиру, и сколько из них забронировали
WITH robots AS (SELECT browser_id FROM browsers WHERE match(user_agent, 'Headless|Bot'))
SELECT source, week, countIf(viewed) AS viewers, round(100 * countIf(viewed AND booked) / viewers, 1) AS percent
FROM (
  SELECT toDate(time, 'Europe/Moscow') AS day, if(day < '2030-10-15', 'до', 'после') AS week, browser_id, max(event = 'view') AS viewed, max(event = 'booking') AS booked
  FROM events
  WHERE browser_id NOT IN (SELECT browser_id FROM robots) AND (day BETWEEN '2030-10-07' AND '2030-10-13' OR day BETWEEN '2030-10-16' AND '2030-10-22')
  GROUP BY day, browser_id
) AS e JOIN visits AS v ON v.day = e.day AND v.browser_id = e.browser_id
GROUP BY source, week
ORDER BY source, week;
