WITH
  so_far AS (
    SELECT
      test,
      day,
      version,
      sum(people) OVER days AS n,
      sum(booked) OVER days / n AS part
    FROM aa_days
    WINDOW days AS (
      PARTITION BY test, version ORDER BY day)
  ),
  looks AS (
    SELECT
      test,
      day,
      max(part) - min(part) AS difference,
      1.96 * sqrt(sum(part * (1 - part) / n)) AS margin
    FROM so_far
    GROUP BY test, day
  )
SELECT
  countIf(day = 14 AND difference > margin) AS last_day,
  uniqExactIf(test, difference > margin) AS any_day
FROM looks;
