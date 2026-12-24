export async function load(client, rows) {
  let batch = [];

  const send = async () => {
    if (batch.length === 0) return;
    await client.insert({
      table: 'old_events',
      values: batch,
      format: 'JSONEachRow',
    });
    batch = [];
  };

  for await (const row of rows) {
    batch.push(row);
    if (batch.length === 10_000) await send();
  }
  await send();
}
