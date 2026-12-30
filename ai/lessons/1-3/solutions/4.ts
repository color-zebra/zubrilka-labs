/** Какие группы вопросов стали хуже хотя бы в одном прогоне. Пустой список — можно выпускать. */
export function worseGroups(before: Scores, runs: Scores[]): string[] {
  return Object.keys(before).filter((group) => runs.some((run) => (run[group]?.good ?? 0) < before[group].good));
}
