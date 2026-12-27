export const pool = new pg.Pool({
  max: 10,
  statement_timeout: 2000,
});
