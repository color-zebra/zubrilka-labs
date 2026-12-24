SELECT device,
  uniqExactIf(visitor, kind = 'form') AS opened,
  uniqExactIf(visitor, kind = 'booking') AS booked,
  round(100 * booked / opened, 1) AS share
FROM events
GROUP BY device;
