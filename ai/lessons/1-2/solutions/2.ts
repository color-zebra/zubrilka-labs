/** Вызывается при каждом запуске сервера. */
export async function refreshIndex(): Promise<Changes> {
  const wanted = collectPieces();
  const saved = allPieces();
  const fresh = wanted.filter((piece) => !saved.some((old) => old.hash === piece.hash));
  const gone = saved.filter((old) => !wanted.some((piece) => piece.hash === old.hash));
  if (fresh.length > 0) savePieces(fresh, await vectorsOf(fresh));
  removePieces(gone.map(({ id }) => id));
  return { added: fresh.length, removed: gone.length };
}
