@Post()
async create(@Body() body: NewFlat) {
  const address = await checkAddress(body.address);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO flats (host_id, title, city, address, price_per_night, lat, lng)
       VALUES ($1, $2, 'Сочи', $3, $4, 43.6, 39.7)
       RETURNING id, address`,
      [body.hostId, body.title, address, body.price],
    );
    await client.query('COMMIT');
    return rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
