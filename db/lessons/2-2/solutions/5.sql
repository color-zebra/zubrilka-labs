SELECT id, paid_at, amount
FROM payments
WHERE (paid_at, id)
  < ('2029-09-10 02:32:09+00', 2130542)
ORDER BY paid_at DESC, id DESC
LIMIT 20;
