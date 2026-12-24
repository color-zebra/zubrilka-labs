@Get(':id')
async card(@Param('id', ParseIntPipe) id: number) {
  const key = `card:${id}`;
  const saved = await quickly(redis.get(key));
  if (saved) return JSON.parse(saved);

  const card = await loadCard(id);
  await quickly(
    redis.set(key, JSON.stringify(card), {
      EX: 600,
    }),
  );
  return card;
}

@Patch(':id')
async changePrice(
  @Param('id', ParseIntPipe) id: number,
  @Body('price', ParseIntPipe) price: number,
) {
  const { rows } = await pool.query(
    `UPDATE apartments SET price_per_night = $2
     WHERE id = $1
     RETURNING id, price_per_night`,
    [id, price],
  );
  if (rows.length === 0) {
    throw new NotFoundException('Квартиры нет');
  }
  await quickly(redis.del(`card:${id}`));
  return rows[0];
}
