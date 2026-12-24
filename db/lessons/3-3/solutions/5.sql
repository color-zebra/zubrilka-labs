CREATE OR REPLACE TABLE hourly_metrics
ENGINE = MergeTree
ORDER BY (route, hour) AS
SELECT route,
  toStartOfHour(at) AS hour,
  count() AS requests,
  sum(ms) AS ms_sum,
  countIf(ms > 500) AS slow
FROM request_metrics
GROUP BY route, hour;
