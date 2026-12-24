@Get()
async list(
  @Query('guest', ParseIntPipe) guest: number,
) {
  const { rows } = await pool.query(
    `SELECT b.id, a.title, b.check_in,
            b.check_out, b.status,
            COALESCE(sum(p.amount), 0)::integer
              AS paid
     FROM bookings AS b
     JOIN apartments AS a
       ON a.id = b.apartment_id
     LEFT JOIN payments AS p
       ON p.booking_id = b.id
     WHERE b.guest_id = $1
     GROUP BY b.id, a.id
     ORDER BY b.check_in DESC, b.id DESC`,
    [guest],
  );
  return rows;
}
