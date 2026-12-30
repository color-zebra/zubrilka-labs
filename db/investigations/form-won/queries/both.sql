-- Сколько браузеров видели одну форму и сколько — обе
SELECT groups, count() AS browsers
FROM (
  SELECT browser_id, arrayStringConcat(arraySort(groupUniqArray(variant)), ' + ') AS groups
  FROM experiments
  WHERE experiment = 'form-one-screen'
  GROUP BY browser_id
)
GROUP BY groups
ORDER BY browsers DESC;
