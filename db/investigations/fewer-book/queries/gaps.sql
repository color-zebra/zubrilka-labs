-- Сколько прошло от одной открытой квартиры до следующей у того же человека с компьютера
WITH robots AS (SELECT browser_id FROM browsers WHERE match(user_agent, 'Headless|Bot'))
SELECT multiIf(gap <= 2, 'до 2 с', gap <= 10, '3–10 с', gap <= 60, '11–60 с', 'больше минуты') AS pause,
  countIf(day < '2030-10-15') AS before, countIf(day > '2030-10-15') AS after
FROM (
  SELECT toDate(time, 'Europe/Moscow') AS day,
    dateDiff('second', lagInFrame(time) OVER (PARTITION BY browser_id, toDate(time, 'Europe/Moscow') ORDER BY time ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW), time) AS gap,
    row_number() OVER (PARTITION BY browser_id, toDate(time, 'Europe/Moscow') ORDER BY time) AS n
  FROM events WHERE event = 'view' AND device = 'компьютер' AND browser_id NOT IN (SELECT browser_id FROM robots)
)
WHERE n > 1 AND (day BETWEEN '2030-10-07' AND '2030-10-13' OR day BETWEEN '2030-10-16' AND '2030-10-22')
GROUP BY pause
ORDER BY min(gap);
