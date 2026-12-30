SELECT
  test,
  uniqExactIf(visitor_id, version = 'старая') AS old,
  uniqExactIf(visitor_id, version = 'новая') AS new,
  round(sqrt(old + new)) AS usual,
  abs(old - new) / 2 AS away,
  round(away / sqrt(old + new), 1) AS times
FROM experiments
WHERE test IN ('форма, запуск 1', 'форма, запуск 2')
GROUP BY test
ORDER BY test;
