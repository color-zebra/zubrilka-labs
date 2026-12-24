CREATE INDEX ON apartments
  (city_id, price_per_night, id)
WHERE published_on IS NOT NULL;
