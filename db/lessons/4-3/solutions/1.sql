SELECT
  count() AS requested,
  countIf(signed_at IS NOT NULL) AS signed,
  countIf(signed_at IS NOT NULL
    AND id IN (SELECT company_id FROM bookings)) AS booked
FROM companies
WHERE requested_at IS NOT NULL;
