CREATE TABLE apartments (
  id integer,
  owner_id integer,
  city text,
  title text,
  address text,
  rooms integer,
  area numeric(5, 1),
  price_per_night integer,
  pets_allowed boolean,
  published_on date
);
