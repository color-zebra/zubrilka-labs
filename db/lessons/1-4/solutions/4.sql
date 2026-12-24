SELECT p.id, p.amount,
       t.payment_id AS bank_id, t.amount AS bank
FROM payments AS p
FULL JOIN bank_transfers AS t
  ON t.payment_id = p.id
WHERE p.id IS NULL
   OR (t.payment_id IS NULL AND p.amount > 0);
