async function drain(table: string, send: Send) {
  return transaction(async (client) => {
    const { rows } = await client.query(
      `DELETE FROM ${table}
       WHERE id = ANY(ARRAY(
         SELECT id FROM ${table}
         ORDER BY id
         LIMIT 100
         FOR UPDATE SKIP LOCKED
       ))
       RETURNING id, kind, payload`,
    );
    if (rows.length > 0) await send(rows);
    return rows.length;
  });
}
