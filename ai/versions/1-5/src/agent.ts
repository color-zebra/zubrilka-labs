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

/** Без этих проверок решение не принимаем. */
const NEEDED = ['price_range', 'find_address'];

/** Решение, если модель его сдала. Сдала вместе с просьбами или без проверок, то есть не прочитав ответов, — не считается. */
function verdictIn({ messages }: Progress, { calls }: Reply): Verdict | null {
  const args = calls.find((call) => call.function.name === 'propose')?.function.arguments;
  if (!args || calls.length > 1 || NEEDED.some((name) => !messages.some((message) => message.tool_name === name))) return null;
  const decision = (['publish', 'ask_owner', 'human'] as const).find((known) => known === args.decision);
  return { decision: decision ?? 'human', reason: String(args.reason ?? 'причину агент не назвал') };
}

const TOO_EARLY = 'Решение не принято: сначала узнай цену и проверь дом.';

/** Вызывает всё, что попросила модель, и дописывает в переписку её просьбу и ответы. */
function runCalls({ messages }: Progress, { text, calls }: Reply) {
  // Решение вместе с просьбами — догадка: ответов модель ещё не видела. В переписку его не берём, пусть решит заново.
  const asked = calls.length > 1 ? calls.filter((call) => call.function.name !== 'propose') : calls;
  messages.push({ role: 'assistant', content: text, tool_calls: asked });
  for (const { function: call } of asked) {
    messages.push({ role: 'tool', tool_name: call.name, content: call.name === 'propose' ? TOO_EARLY : runTool(call) });
  }
  if (asked.length === 0) messages.push({ role: 'user', content: 'Сдай решение: вызови propose.' });
}

/** Проверяет одно объявление и возвращает решение. night — номер смены. */
export async function reviewListing(night: number, listing: NewListing): Promise<Verdict> {
  const progress: Progress = { messages: firstMessages(listing), steps: 0, tokens: 0 };
  while (true) {
    const reply = await chat({ messages: progress.messages, tools: AGENT_TOOLS, signal: AbortSignal.timeout(settings.timeoutMs) });
    const verdict = verdictIn(progress, reply);
    if (verdict) return verdict;
    runCalls(progress, reply);
  }
}
