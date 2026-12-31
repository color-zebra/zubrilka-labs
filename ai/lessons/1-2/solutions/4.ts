/** Ближайшие к вопросу куски, самый близкий — первым. Чужие договоры в сравнении не участвуют. */
export function nearest(vector: number[], user: User, limit: number): Found[] {
  return allPieces()
    .filter((piece) => piece.owner === null || piece.owner === user.id)
    .map((piece) => ({ ...piece, score: similarity(piece.vector, vector) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
