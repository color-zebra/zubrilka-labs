WITH drafts AS (
  SELECT
    draft_id,
    windowFunnel(86400)(
      occurred_at,
      name = 'company_booking_started',
      step = 'residents',
      step = 'payment',
      name = 'company_booking_created') AS reached,
    max(name = 'company_booking_created') AS created
  FROM section_events
  WHERE draft_id > 0
  GROUP BY draft_id
)
SELECT
  reached,
  count() AS drafts,
  countIf(created) AS created_later
FROM drafts
GROUP BY reached
ORDER BY reached;
