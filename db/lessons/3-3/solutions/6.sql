SELECT toDate(hour) AS day,
  round(sum(ms_sum) / sum(requests), 1) AS average,
  round(100 * sum(slow) / sum(requests), 2) AS share
FROM hourly_metrics
WHERE route = 'главная' AND hour >= '2029-09-05'
GROUP BY day
ORDER BY day;
