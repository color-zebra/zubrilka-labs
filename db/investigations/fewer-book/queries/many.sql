-- Сколько разных квартир за день открыл один человек с компьютера: сколько таких людей
WITH robots AS (SELECT browser_id FROM browsers WHERE match(user_agent, 'Headless|Bot'))
SELECT multiIf(flats = 1, '1', flats <= 3, '2–3', flats <= 7, '4–7', flats <= 15, '8–15', 'больше 15') AS opened,
  countIf(day < '2030-10-15') AS before,
  countIf(day > '2030-10-15') AS after
FROM (
  SELECT toDate(time, 'Europe/Moscow') AS day, browser_id, uniqExact(details) AS flats
  FROM events
  WHERE event = 'view' AND device = 'компьютер' AND browser_id NOT IN (SELECT browser_id FROM robots)
    AND (day BETWEEN '2030-10-07' AND '2030-10-13' OR day BETWEEN '2030-10-16' AND '2030-10-22')
  GROUP BY day, browser_id
)
GROUP BY opened
ORDER BY min(flats);
