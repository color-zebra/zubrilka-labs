\! dropdb --if-exists klyuch_copy
\! createdb klyuch_copy
\! pg_restore -d klyuch_copy -t apartments 2-6/apartments.dump

\connect klyuch_copy
\copy apartments (id, price_per_night) TO '2-6/prices.csv'

\connect klyuch
CREATE TEMP TABLE old_prices (
  id integer PRIMARY KEY,
  price_per_night integer NOT NULL
);
\copy old_prices FROM '2-6/prices.csv'

UPDATE apartments AS a
SET price_per_night = o.price_per_night
FROM old_prices AS o
WHERE o.id = a.id
  AND a.price_per_night = 3200;
