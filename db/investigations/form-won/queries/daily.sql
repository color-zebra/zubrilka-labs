-- Те же люди из отчёта, по дню первого показа формы
WITH robots AS (
  SELECT browser_id FROM events GROUP BY browser_id, toStartOfMinute(time) HAVING count() >= 5
)
SELECT
  toDate(shown, 'Europe/Moscow') AS day,
  countIf(variant = 'old') AS old,
  countIf(variant = 'new') AS new
FROM (
  SELECT variant, e.browser_id AS id, min(shown_at) AS shown
  FROM experiments AS e
  JOIN browsers AS b ON b.browser_id = e.browser_id
  WHERE e.browser_id NOT IN (SELECT browser_id FROM robots)
  GROUP BY variant, id
)
GROUP BY day
ORDER BY day;
