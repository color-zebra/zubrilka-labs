// Превращает тексты в векторы: по 768 чисел на текст. У текстов с похожим смыслом векторы похожи.
import { settings } from './settings.ts';

/** Эта модель просит подсказать, что перед ней: вопрос или документ. Так написано в её описании. */
const PREFIX = { question: 'task: search result | query: ', document: 'title: none | text: ' };

/** signal — сигнал отмены: вектор вопроса тоже нельзя ждать вечно. */
export async function embed(texts: string[], kind: keyof typeof PREFIX, signal?: AbortSignal): Promise<number[][]> {
  const response = await fetch(`${settings.modelUrl}/api/embed`, {
    method: 'POST',
    body: JSON.stringify({
      model: settings.embedder,
      input: texts.map((text) => PREFIX[kind] + text),
      options: { num_thread: settings.threads },
    }),
    signal,
  });
  const body = await response.json();
  if (!response.ok) throw new Error(`Модель векторов ответила ошибкой ${response.status}: ${body.error}`);
  return body.embeddings;
}

/** Насколько похожи два вектора: 1 — одинаковы, около 0 — ничего общего. Длина векторов у этой модели всегда 1. */
export const similarity = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i];
  return sum;
};
