-- Выписка банка: чужие данные, поэтому без ключей. Возвратов в ней нет, один платёж пропал, один незнакомый.
CREATE TABLE bank_transfers (
  payment_id integer,
  amount integer,
  received_on date
);

INSERT INTO bank_transfers
SELECT id, amount, paid_at::date FROM payments WHERE amount > 0 AND id <> 13;

INSERT INTO bank_transfers VALUES (99, 7800, '2026-08-02');
