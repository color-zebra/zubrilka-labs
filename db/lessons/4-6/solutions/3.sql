WITH weeks AS (
  SELECT
    visitor_id,
    1 + intDiv(toDate(at, 'Europe/Moscow')
      - toDate('2030-02-25'), 7) AS week,
    max(kind = 'нажатие') AS clicked
  FROM experiments
  WHERE test = 'подборка' AND version = 'с подборкой'
  GROUP BY visitor_id, week
)
SELECT
  w.week,
  round(100 * avgIf(w.clicked,
    toDate(b.first_seen, 'Europe/Moscow') < '2030-02-25'))
    AS regulars,
  round(100 * avgIf(w.clicked,
    toDate(b.first_seen, 'Europe/Moscow') >= '2030-02-25'))
    AS newcomers
FROM weeks AS w
JOIN browsers AS b ON b.visitor_id = w.visitor_id
GROUP BY w.week
ORDER BY w.week;
