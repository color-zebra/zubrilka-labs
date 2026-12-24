@Post()
async create(@Body() body: NewBooking) {
  const { apartmentId, guestId } = body;
  const { checkIn, checkOut } = body;
  const { rows: apartments } = await pool.query(
    `SELECT price_per_night
     FROM apartments
     WHERE id = $1`,
    [apartmentId],
  );
  if (apartments.length === 0) {
    throw new NotFoundException('Квартиры нет');
  }
  const { rows: busy } = await pool.query(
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
  const { rows } = await pool.query(
    `INSERT INTO bookings
       (apartment_id, guest_id,
        check_in, check_out, price_per_night)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT DO NOTHING
     RETURNING id, status`,
    [apartmentId, guestId, checkIn, checkOut,
      apartments[0].price_per_night],
  );
  if (rows.length === 0) {
    throw new ConflictException('Даты заняты');
  }
  return rows[0];
}
