async function saveEvent(
  client: pg.PoolClient,
  kind: string,
  booking: Booking,
) {
  await client.query(
    `INSERT INTO outbox (kind, payload)
     VALUES ($1, $2)`,
    [kind, booking],
  );
}

@Post()
async create(@Body() body: NewBooking) {
  return transaction(async (client) => {
    const booking =
      await insertBooking(client, body);
    await saveEvent(client, 'booking', booking);
    const id = booking.booking_id;
    return { id, status: 'new' };
  });
}

@Post(':id/cancel')
async cancel(
  @Param('id', ParseIntPipe) id: number,
) {
  return transaction(async (client) => {
    const booking = await cancelBooking(client, id);
    if (booking) {
      await saveEvent(client, 'cancel', booking);
    }
    return { id, status: 'cancelled' };
  });
}
