@Post()
async create(@Body() body: NewBooking) {
  const { apartmentId, guestId } = body;
  const { checkIn, checkOut } = body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: apartments } = await client.query(
      `SELECT price_per_night
       FROM apartments
       WHERE id = $1
       FOR UPDATE`,
      [apartmentId],
    );
    if (apartments.length === 0) {
      throw new NotFoundException('Квартиры нет');
    }
    const { rows: busy } = await client.query(
      `SELECT id
       FROM bookings
       WHERE apartment_id = $1
         AND status <> 'cancelled'
         AND check_in < $3
         AND check_out > $2`,
      [apartmentId, checkIn, checkOut],
    );
    if (busy.length > 0) {
      throw new ConflictException('Даты заняты');
    }
    const { rows } = await client.query(
      `INSERT INTO bookings
         (apartment_id, guest_id,
          check_in, check_out, price_per_night)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, status`,
      [apartmentId, guestId, checkIn, checkOut,
        apartments[0].price_per_night],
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
