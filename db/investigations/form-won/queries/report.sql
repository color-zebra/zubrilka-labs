-- Отчёт о тесте: люди и доля забронировавших в каждой группе
WITH
  -- Роботы: пять и больше событий за одну минуту
  robots AS (
    SELECT browser_id
    FROM events
    GROUP BY browser_id, toStartOfMinute(time)
    HAVING count() >= 5
  ),
  people AS (
    SELECT variant, e.browser_id AS id, min(shown_at) AS shown
    FROM experiments AS e
    JOIN browsers AS b ON b.browser_id = e.browser_id
    WHERE experiment = 'form-one-screen'
      AND e.browser_id NOT IN (SELECT browser_id FROM robots)
    GROUP BY variant, id
  ),
  booked AS (
    SELECT browser_id AS id FROM events WHERE event = 'booking' GROUP BY id
  )
SELECT
  variant,
  count() AS people,
  countIf(id IN (SELECT id FROM booked)) AS bookings,
  round(100 * bookings / people, 1) AS percent
FROM people
GROUP BY variant
ORDER BY variant DESC;
