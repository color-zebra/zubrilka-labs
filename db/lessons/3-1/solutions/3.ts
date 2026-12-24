@Get(':id/summary')
async summary(
  @Param('id', ParseIntPipe) id: number,
  @Query('from') from: string,
  @Query('to') to: string,
  @Query('rooms') rooms?: string,
) {
  const key = 'summary:' +
    [id, from, to, rooms ?? 'any'].join(':');
  const saved = await quickly(redis.get(key));
  if (saved) return JSON.parse(saved);

  const answer = await countFree(
    id, from, to, rooms,
  );
  await quickly(
    redis.set(key, JSON.stringify(answer), {
      EX: 60,
    }),
  );
  return answer;
}
