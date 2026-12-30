WITH
  made AS (
    SELECT booking_id, visitor_id, user_id, occurred_at
    FROM section_events
    WHERE name = 'company_booking_created'
      AND sent_by = 'сервер'
      AND toDate(occurred_at, 'Europe/Moscow')
        BETWEEN '2030-03-06' AND '2030-03-12'
  ),
  by_browser AS (
    SELECT visitor_id, min(occurred_at) AS first_view
    FROM section_events
    WHERE name = 'apartment_viewed'
    GROUP BY visitor_id
  ),
  owners AS (
    SELECT visitor_id, max(user_id) AS owner
    FROM section_events
    WHERE user_id > 0
    GROUP BY visitor_id
    HAVING uniqExact(user_id) = 1
  ),
  by_person AS (
    SELECT
      if(e.user_id > 0, e.user_id, o.owner) AS person,
      min(e.occurred_at) AS first_view
    FROM section_events AS e
    LEFT JOIN owners AS o ON o.visitor_id = e.visitor_id
    WHERE e.name = 'apartment_viewed'
    GROUP BY person
  )
SELECT
  count() AS bookings,
  countIf(b.first_view > 0
    AND b.first_view < m.occurred_at) AS same_browser,
  countIf(p.first_view > 0
    AND p.first_view < m.occurred_at) AS same_person
FROM made AS m
LEFT JOIN by_browser AS b ON b.visitor_id = m.visitor_id
LEFT JOIN by_person AS p ON p.person = m.user_id;
