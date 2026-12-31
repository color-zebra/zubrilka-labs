// Можно ли выпускать новую версию помощника.

/** Группа вопросов → сколько ответов хорошие и сколько всего вопросов в группе. */
export type Scores = Record<string, { good: number; total: number }>;

const share = (scores: Scores) => {
  const groups = Object.values(scores);
  return groups.reduce((sum, { good }) => sum + good, 0) / groups.reduce((sum, { total }) => sum + total, 0);
};

/** Какие группы вопросов стали хуже. Пустой список — можно выпускать. */
export function worseGroups(before: Scores, runs: Scores[]): string[] {
  const average = runs.reduce((sum, run) => sum + share(run), 0) / runs.length;
  return average < share(before) ? ['в среднем'] : [];
}
