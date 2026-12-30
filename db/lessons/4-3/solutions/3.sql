SELECT
  device,
  uniqExactIf(draft_id, name = 'company_booking_started')
    AS started,
  uniqExactIf(draft_id, step = 'residents') AS residents,
  uniqExactIf(draft_id, step = 'payment') AS payment,
  uniqExactIf(draft_id, name = 'company_booking_created')
    AS created
FROM section_events
WHERE draft_id > 0
GROUP BY device;
