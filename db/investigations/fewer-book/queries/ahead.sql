-- Сколько людей за неделю просили квартиры и у скольких все просьбы были с пометкой prefetch, а цену на даты никто не спросил
WITH robots AS (SELECT browser_id FROM browsers WHERE match(user_agent, 'Headless|Bot'))
SELECT if(day < '2030-10-15', '7–13 октября', '16–22 октября') AS week, count() AS people, countIf(asked = ahead AND quoted = 0) AS only_ahead
FROM (
  SELECT toDate(time, 'Europe/Moscow') AS day, browser_id, countIf(path NOT LIKE '%/quote%') AS asked,
    countIf(sec_purpose = 'prefetch') AS ahead, countIf(path LIKE '%/quote%') AS quoted
  FROM requests
  WHERE path LIKE '/flats/%' AND browser_id NOT IN (SELECT browser_id FROM robots)
    AND (day BETWEEN '2030-10-07' AND '2030-10-13' OR day BETWEEN '2030-10-16' AND '2030-10-22')
  GROUP BY day, browser_id
)
-- Цену на даты человек мог спросить уже после полуночи: в новый день без самой квартиры его не считаем.
WHERE asked > 0
GROUP BY week
ORDER BY min(day);
