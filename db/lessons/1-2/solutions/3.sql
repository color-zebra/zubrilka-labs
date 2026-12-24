SELECT id, title
FROM apartments
WHERE published_on IS NOT NULL
  AND (pets_allowed = false
       OR pets_allowed IS NULL);
