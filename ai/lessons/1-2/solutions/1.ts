/** На скольких вопросах нужная фраза есть в первых трёх кусках. */
export function foundInTop3(results: Result[]): number {
  return results.filter(({ phrase, pieces }) => pieces.slice(0, 3).some((piece) => piece.includes(phrase))).length;
}
