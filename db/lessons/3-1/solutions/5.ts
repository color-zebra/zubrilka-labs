const loading = new Map<number, Promise<unknown>>();

function loadOnce(id: number) {
  const started = loading.get(id);
  if (started) return started;

  const work = loadAndSave(id).finally(() => {
    loading.delete(id);
  });
  loading.set(id, work);
  return work;
}

async function loadAndSave(id: number) {
  const card = await loadCard(id);
  await quickly(
    redis.set(`card:${id}`, JSON.stringify(card), {
      EX: 600,
    }),
  );
  return card;
}

@Get(':id')
async card(@Param('id', ParseIntPipe) id: number) {
  const key = `card:${id}`;
  const saved = await quickly(redis.get(key));
  if (saved) return JSON.parse(saved);
  return loadOnce(id);
}
