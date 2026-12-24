SELECT id, title
FROM apartments
WHERE pets_allowed IS NULL
  AND published_on IS NOT NULL;
