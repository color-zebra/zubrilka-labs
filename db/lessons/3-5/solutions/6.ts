async function dropCards(events: OutboxEvent[]) {
  const keys = events.map(
    ({ payload }) => `card:${payload.apartment_id}`,
  );
  await redis.del(keys);
}

// apartments.ts
@Patch(':id')
async changePrice(
  @Param('id', ParseIntPipe) id: number,
  @Body('price', ParseIntPipe) price: number,
) {
  const row = await transaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE apartments SET price_per_night = $2
       WHERE id = $1
       RETURNING id, price_per_night`,
      [id, price],
    );
    if (rows.length === 0) {
      throw new NotFoundException('Квартиры нет');
    }
    await client.query(
      `INSERT INTO card_outbox (kind, payload)
       VALUES ('price', $1)`,
      [{ apartment_id: id }],
    );
    return rows[0];
  });
  await quickly(redis.del(`card:${id}`));
  return row;
}
