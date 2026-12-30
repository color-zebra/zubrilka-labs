WITH
  visits AS (
    SELECT DISTINCT
      company_id,
      toStartOfMonth(
        toDate(created_at, 'Europe/Moscow')) AS month
    FROM bookings
    WHERE company_id > 0
  ),
  starts AS (
    SELECT company_id, min(month) AS started
    FROM visits
    GROUP BY company_id
  )
SELECT
  s.started AS cohort,
  countIf(v.month = cohort) AS size,
  if(cohort + INTERVAL 1 MONTH <= '2030-03-01',
    countIf(v.month = cohort + INTERVAL 1 MONTH),
    NULL) AS after_1,
  if(cohort + INTERVAL 2 MONTH <= '2030-03-01',
    countIf(v.month = cohort + INTERVAL 2 MONTH),
    NULL) AS after_2,
  if(cohort + INTERVAL 3 MONTH <= '2030-03-01',
    countIf(v.month = cohort + INTERVAL 3 MONTH),
    NULL) AS after_3
FROM visits AS v
JOIN starts AS s ON s.company_id = v.company_id
GROUP BY cohort
ORDER BY cohort;
