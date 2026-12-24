@Get()
async search(@Query('title') title: string) {
  const { rows } = await pool.query(
    `SELECT id, title, price_per_night
     FROM apartments
     WHERE title ILIKE '%' || $1 || '%'
     ORDER BY id
     LIMIT 20`,
    [title],
  );
  return rows;
}
