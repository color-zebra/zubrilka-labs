-- Люди из отчёта: сколько из ста пришли с телефона такого возраста
WITH robots AS (
  SELECT browser_id FROM events GROUP BY browser_id, toStartOfMinute(time) HAVING count() >= 5
)
SELECT
  multiIf(phone_year <= 2024, 'старше пяти лет', phone_year <= 2027, 'от двух до пяти лет', 'новее') AS phone,
  round(100 * countIf(variant = 'old') / sum(countIf(variant = 'old')) OVER (), 1) AS old_percent,
  round(100 * countIf(variant = 'new') / sum(countIf(variant = 'new')) OVER (), 1) AS new_percent
FROM (
  SELECT DISTINCT variant, e.browser_id, b.phone_year
  FROM experiments AS e
  JOIN browsers AS b ON b.browser_id = e.browser_id
  WHERE e.browser_id NOT IN (SELECT browser_id FROM robots)
)
GROUP BY phone
ORDER BY old_percent;
