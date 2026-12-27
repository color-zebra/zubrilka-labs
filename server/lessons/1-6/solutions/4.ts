@Get(':id/summary')
async summary(@Param('id', ParseIntPipe) id: number) {
  const { rows: flats } = await pool.query(
    `SELECT id, title
     FROM flats
     WHERE host_id = $1
     ORDER BY id`,
    [id],
  );
  const { rows: stays } = await pool.query(
    `SELECT flat_id AS "flatId", check_in AS "from", check_out AS "to"
     FROM bookings
     WHERE status <> 'cancelled'
       AND flat_id = ANY($1)
       AND check_in < '2031-01-01'
       AND check_out > '2030-01-01'
     ORDER BY id`,
    [flats.map((flat) => flat.id)],
  );
  return flats.map((flat) => ({
    flatId: flat.id,
    title: flat.title,
    nights: countNights(flat.id, stays),
  }));
}
