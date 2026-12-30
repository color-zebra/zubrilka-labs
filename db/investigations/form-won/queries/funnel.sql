-- Сервер отдал форму → страница записала показ → человек попал в отчёт
WITH
  robots AS (
    SELECT browser_id FROM events GROUP BY browser_id, toStartOfMinute(time) HAVING count() >= 5
  ),
  shown AS (SELECT DISTINCT browser_id, variant FROM experiments),
  counted AS (
    SELECT browser_id, variant FROM shown
    WHERE browser_id IN (SELECT browser_id FROM browsers) AND browser_id NOT IN (SELECT browser_id FROM robots)
  )
SELECT
  details AS variant,
  uniqExact(browser_id) AS opened,
  uniqExactIf(browser_id, (browser_id, details) IN (SELECT browser_id, variant FROM shown)) AS shown_count,
  uniqExactIf(browser_id, (browser_id, details) IN (SELECT browser_id, variant FROM counted)) AS in_report
FROM events
WHERE event = 'form'
GROUP BY variant
ORDER BY variant DESC;
