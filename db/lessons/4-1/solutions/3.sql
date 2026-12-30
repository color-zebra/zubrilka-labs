SELECT
  uniqExact(visitor_id) AS browsers,
  uniqExactIf(user_id, user_id > 0) AS people,
  uniqExactIf(company_id, company_id > 0) AS companies,
  browsers - uniqExactIf(visitor_id, user_id > 0)
    AS unknown
FROM section_events
WHERE toDate(occurred_at, 'Europe/Moscow') = '2030-03-12'
  AND user_id NOT IN (SELECT user_id FROM staff)
  AND visitor_id NOT IN (
    SELECT visitor_id
    FROM browsers
    WHERE agent NOT LIKE 'Mozilla%'
  );
