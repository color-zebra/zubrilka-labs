SELECT id, title
FROM apartments
WHERE search @@
  websearch_to_tsquery('russian',
    'камин озеро -мансарда')
ORDER BY id;
