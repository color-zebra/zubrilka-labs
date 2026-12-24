SELECT count(*) AS payments, sum(amount) AS total
FROM payments
WHERE paid_at >= '2029-09-09 00:00+03'
  AND paid_at < '2029-09-10 00:00+03';
