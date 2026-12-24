SELECT id, title
FROM apartments,
  websearch_to_tsquery('russian',
    'камин озеро') AS q
WHERE search @@ q
ORDER BY ts_rank(search, q) DESC, id
LIMIT 10;
