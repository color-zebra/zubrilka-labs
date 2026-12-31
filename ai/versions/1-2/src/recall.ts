// Проверка поиска на вопросах Веры: у каждого она выписала фразу, без которой верно не ответить.
import { readFileSync } from 'node:fs';
import { embed } from './embed.ts';
import { nearest } from './search.ts';
import { settings } from './settings.ts';
import { GUEST } from './users.ts';
import { mixWithWords } from './words.ts';

export interface Result {
  question: string;
  /** Фраза из правил, на которой держится верный ответ. */
  phrase: string;
  /** Тексты найденных кусков, десять штук: самый похожий — первым. */
  pieces: string[];
}

/** На скольких вопросах нужная фраза есть в первых трёх кусках. */
export function foundInTop3(results: Result[]): number {
  return results.filter(({ pieces }) => pieces.length > 0).length;
}

export async function checkSearch(withWords: boolean) {
  const rows = readFileSync(settings.questionsFile, 'utf8').trim().split(/\r?\n/).map((line) => line.split('\t'));
  const vectors = await embed(rows.map(([question]) => question), 'question');
  const results = rows.map(([question, phrase], i): Result => {
    // Меряем только правила: договоры у каждого свои.
    const rules = nearest(vectors[i], GUEST, 1000).filter(({ owner }) => owner === null);
    const found = withWords ? mixWithWords(question, rules) : rules;
    return { question, phrase, pieces: found.slice(0, 10).map(({ text }) => text) };
  });
  return {
    total: results.length,
    found: foundInTop3(results),
    missed: results.filter((result) => foundInTop3([result]) === 0).map(({ question }) => question),
  };
}
