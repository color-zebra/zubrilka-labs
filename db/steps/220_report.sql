-- Урок 2-2: индексы под отчёты и доход хозяев по месяцам.
CREATE INDEX payments_booking_id_idx ON payments (booking_id);
CREATE INDEX payments_paid_at_idx ON payments (paid_at);
CREATE INDEX apartments_owner_id_idx ON apartments (owner_id);

CREATE MATERIALIZED VIEW owner_income AS
SELECT a.owner_id, date_trunc('month', p.paid_at)::date AS month, sum(p.amount) AS income
FROM payments AS p
JOIN bookings AS b ON b.id = p.booking_id
JOIN apartments AS a ON a.id = b.apartment_id
GROUP BY a.owner_id, month;
CREATE UNIQUE INDEX owner_income_key ON owner_income (owner_id, month);
ANALYZE owner_income;
