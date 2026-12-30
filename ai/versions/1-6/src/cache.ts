// Кэш ответов: на повторный вопрос модель не тратим. Живёт в памяти, поэтому после перезапуска он пуст.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { answer as think, type Answer } from './assistant.ts';
import { logged } from './journal.ts';
import { settings } from './settings.ts';
import type { User } from './users.ts';

const cache = new Map<string, Answer>();

/** Отвечает модель, и работа попадает в журнал. Готового ответа из кэша там не будет: модель не работала. */
const answer = (question: string, user: User) => logged('ответ жильцу', () => think(question, user));

/** Отпечаток правил и договоров: изменилась хоть одна буква — отпечаток другой. */
export function rulesVersion(): string {
  const hash = createHash('sha256').update(readFileSync(settings.contractsFile));
  for (const name of readdirSync(settings.rulesDir).sort()) hash.update(readFileSync(`${settings.rulesDir}/${name}`));
  return hash.digest('hex');
}

/** Отвечает жильцу. Уже отвечали — берёт готовый ответ. */
export async function answerOnce(question: string, user: User): Promise<Answer> {
  const saved = cache.get(question);
  if (saved) return saved;
  const fresh = await answer(question, user);
  cache.set(question, fresh);
  return fresh;
}
