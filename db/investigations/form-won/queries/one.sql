-- Один из тех, кто видел прежнюю форму, но не попал в отчёт: все его события за тот день
WITH
  robots AS (
    SELECT browser_id FROM events GROUP BY browser_id, toStartOfMinute(time) HAVING count() >= 5
  ),
  one AS (
    SELECT browser_id FROM experiments
    WHERE variant = 'old' AND (browser_id IN (SELECT browser_id FROM robots) OR browser_id NOT IN (SELECT browser_id FROM browsers))
    ORDER BY sipHash64(browser_id)
    LIMIT 1
  )
SELECT formatDateTime(time, '%d.%m %H:%i:%S', 'Europe/Moscow') AS moment, event, details, browser_id
FROM events
WHERE browser_id IN (SELECT browser_id FROM one)
ORDER BY time;
