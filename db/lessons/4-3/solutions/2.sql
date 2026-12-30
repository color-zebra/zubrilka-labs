WITH paths AS (
  SELECT
    toDate(requested_at, 'Europe/Moscow') AS asked,
    toDate(signed_at, 'Europe/Moscow') AS agreed
  FROM companies
  WHERE requested_at IS NOT NULL
)
SELECT
  toStartOfMonth(asked) AS month,
  count() AS requested,
  countIf(agreed <= asked + 45) AS signed,
  if(toLastDayOfMonth(month) + 45 <= '2030-03-31',
    round(100 * signed / requested),
    NULL) AS percent
FROM paths
GROUP BY month
ORDER BY month;
