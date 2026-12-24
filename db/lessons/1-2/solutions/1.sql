CREATE TABLE guests (
  id integer,
  name text,
  email text,
  phone text
);

\copy guests FROM '1-2/guests.csv' CSV HEADER
