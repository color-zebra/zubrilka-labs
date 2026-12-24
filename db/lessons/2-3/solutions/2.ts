@Get(':id/report')
async report(
  @Param('id', ParseIntPipe) id: number,
  @Query('month') month: string,
) {
  const { rows } = await pool.query(
    `SELECT a.id, a.title,
            sum(p.amount)::integer AS income
     FROM apartments AS a
     JOIN bookings AS b ON b.apartment_id = a.id
     JOIN payments AS p ON p.booking_id = b.id
     WHERE a.owner_id = $1
       AND b.check_in >= $2::date
       AND b.check_in
         < $2::date + interval '1 month'
     GROUP BY a.id
     ORDER BY income DESC, a.id`,
    [id, `${month}-01`],
  );
  return rows;
}
