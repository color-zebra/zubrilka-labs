/** Столько готовый ответ годится, миллисекунд. */
const FRESH = 60_000;

const saved = new Map<string, { until: number; answer: Promise<unknown> }>();

/** Готовый ответ под этим ключом, а если его нет или он устарел — новый. */
export function remember<T>(key: string, work: () => Promise<T>): Promise<T> {
  const old = saved.get(key);
  if (old && old.until > Date.now()) return old.answer as Promise<T>;
  const answer = work();
  saved.set(key, { until: Date.now() + FRESH, answer });
  // Ошибку не запоминаем: следующий пусть попробует сам.
  answer.catch(() => saved.delete(key));
  return answer;
}
