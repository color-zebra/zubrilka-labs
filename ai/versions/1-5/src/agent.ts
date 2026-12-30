// Агент: модель в цикле. Она просит инструмент, мы вызываем и отдаём ей ответ, и так, пока она не сдаст решение.
import { chat, type Reply } from './model.ts';
import { AGENT_TOOLS, runTool } from './night-tools.ts';
import { loadProgress, saveProgress, type Progress } from './progress.ts';
import type { Verdict } from './proposals.ts';
import type { NewListing } from './queue.ts';
import { settings } from './settings.ts';

const ROLE = `Ты помогаешь модератору сервиса аренды «Ключ». Проверь одно объявление.
Сначала узнай обычную цену: price_range. Потом проверь дом: find_address. Потом сдай решение: propose.
Цена в обычных пределах и дом известен — publish. Дома в «Ключе» нет — ask_owner. Цена намного ниже обычной — human.`;

/** Сколько раз можно спросить модель об одном объявлении и сколько токенов на него потратить. */
const MAX_STEPS = 8;
const MAX_TOKENS = 6_000;

const firstMessages = ({ id, address, rooms, price, text }: NewListing): Progress['messages'] => [
  { role: 'system', content: ROLE },
  { role: 'user', content: `Объявление № ${id}. Дом: ${address}. Комнат: ${rooms}. Цена: ${price} ₽ в месяц.\nТекст хозяина: ${text}` },
];

/** Решение, если модель его сдала. */
function verdictIn({ calls }: Reply): Verdict | null {
  const args = calls.find((call) => call.function.name === 'propose')?.function.arguments;
  if (!args) return null;
  const decision = (['publish', 'ask_owner', 'human'] as const).find((known) => known === args.decision);
  return { decision: decision ?? 'human', reason: String(args.reason ?? 'причину агент не назвал') };
}

/** Вызывает всё, что попросила модель, и дописывает в переписку её просьбу и ответы. */
function runCalls({ messages }: Progress, { text, calls }: Reply) {
  messages.push({ role: 'assistant', content: text, tool_calls: calls });
  for (const call of calls) messages.push({ role: 'tool', tool_name: call.function.name, content: runTool(call.function) });
  if (calls.length === 0) messages.push({ role: 'user', content: 'Сдай решение: вызови propose.' });
}

/** Проверяет одно объявление и возвращает решение. night — номер смены. */
export async function reviewListing(night: number, listing: NewListing): Promise<Verdict> {
  const progress: Progress = { messages: firstMessages(listing), steps: 0, tokens: 0 };
  while (true) {
    const reply = await chat({ messages: progress.messages, tools: AGENT_TOOLS, signal: AbortSignal.timeout(settings.timeoutMs) });
    const verdict = verdictIn(reply);
    if (verdict) return verdict;
    runCalls(progress, reply);
  }
}
