@Post(':id/cancel')
async cancel(
  @Param('id', ParseIntPipe) id: number,
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT status FROM bookings
       WHERE id = $1
       FOR UPDATE`,
      [id],
    );
    if (rows.length === 0) {
      throw new NotFoundException('Такой брони нет');
    }
    if (rows[0].status === 'cancelled') {
      await client.query('COMMIT');
      return { id, status: 'cancelled' };
    }
    await client.query(
      `UPDATE bookings SET status = 'cancelled'
       WHERE id = $1`,
      [id],
    );
    await client.query(
      `INSERT INTO payments (booking_id, amount)
       SELECT booking_id, -sum(amount)
       FROM payments
       WHERE booking_id = $1
       GROUP BY booking_id
       HAVING sum(amount) <> 0`,
      [id],
    );
    await client.query('COMMIT');
    return { id, status: 'cancelled' };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
