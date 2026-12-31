// Поиск по смыслу: чей вектор ближе к вектору вопроса, тот кусок и нужен.
import { embed, similarity } from './embed.ts';
import { allPieces, type Piece } from './store.ts';
import type { User } from './users.ts';

export interface Found extends Piece {
  /** Насколько кусок похож на вопрос. */
  score: number;
}

/** Ближайшие к вопросу куски, самый близкий — первым. */
export function nearest(vector: number[], user: User, limit: number): Found[] {
  return allPieces()
    .map((piece) => ({ ...piece, score: similarity(piece.vector, vector) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export async function search(question: string, user: User, limit = 3, signal?: AbortSignal): Promise<Found[]> {
  const [vector] = await embed([question], 'question', signal);
  return nearest(vector, user, limit);
}
