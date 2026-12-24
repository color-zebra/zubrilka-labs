SELECT city,
  uniqExactIf(visitor, kind = 'view') AS viewed,
  uniqExactIf(visitor, kind = 'form') AS opened,
  uniqExactIf(visitor, kind = 'booking') AS booked
FROM events
WHERE source = 'реклама'
  AND at >= '2029-08-01' AND at < '2029-09-01'
GROUP BY city;
