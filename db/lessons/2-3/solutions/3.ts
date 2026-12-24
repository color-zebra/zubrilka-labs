@Get(':id/apartments')
async apartments(
  @Param('id', ParseIntPipe) id: number,
) {
  const { rows: apartments } = await pool.query(
    `SELECT id, title
     FROM apartments
     WHERE owner_id = $1
     ORDER BY id`,
    [id],
  );
  const { rows: bookings } = await pool.query(
    `SELECT b.id, b.apartment_id, b.check_in,
            b.check_out, b.status,
            g.name AS guest
     FROM bookings AS b
     JOIN guests AS g ON g.id = b.guest_id
     WHERE b.apartment_id = ANY($1)
       AND b.check_in >= $2
       AND b.status <> 'cancelled'
     ORDER BY b.check_in`,
    [apartments.map((a) => a.id), TODAY],
  );
  const byApartment = Map.groupBy(
    bookings,
    (booking) => booking.apartment_id,
  );
  for (const apartment of apartments) {
    apartment.bookings =
      byApartment.get(apartment.id) ?? [];
  }
  return apartments;
}
