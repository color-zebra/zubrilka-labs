@Post(':id/cancel')
async cancel(
  @Param('id', ParseIntPipe) id: number,
) {
  const client = await pool.connect();
  try {
    const { rows } = await client.query(
      'SELECT status FROM bookings WHERE id = $1',
      [id],
    );
    if (rows.length === 0) {
      throw new NotFoundException('Такой брони нет');
    }
    if (rows[0].status === 'cancelled') {
      throw new ConflictException(
        'Бронь уже отменена',
      );
    }
    await client.query(
      `UPDATE bookings SET status = 'cancelled'
       WHERE id = $1`,
      [id],
    );
    return { id, status: 'cancelled' };
  } finally {
    client.release();
  }
}
