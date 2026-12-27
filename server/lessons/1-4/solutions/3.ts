@Get(':id/quote')
async quote(
  @Param('id', ParseIntPipe) id: number,
  @Query('from') from: string,
  @Query('to') to: string,
) {
  const key = `${id} ${from} ${to}`;
  const saved = quotes.get(key);
  if (saved) return saved;
  const quote = await countQuote(id, from, to);
  quotes.set(key, quote);
  if (quotes.size > 500) {
    const [oldest] = quotes.keys();
    quotes.delete(oldest);
  }
  return quote;
}
