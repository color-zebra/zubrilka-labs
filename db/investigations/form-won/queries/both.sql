-- Сколько браузеров видели одну форму и сколько — обе
SELECT if(forms = 1, 'одну форму', 'обе формы') AS seen, count() AS browsers
FROM (
  SELECT browser_id, uniqExact(variant) AS forms
  FROM experiments
  WHERE experiment = 'form-one-screen'
  GROUP BY browser_id
)
GROUP BY forms
ORDER BY forms;
