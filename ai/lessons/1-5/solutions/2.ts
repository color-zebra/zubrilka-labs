/** Проверяет одно объявление и возвращает решение. night — номер смены. */
export async function reviewListing(night: number, listing: NewListing): Promise<Verdict> {
  const progress = loadProgress(night, listing.id) ?? { messages: firstMessages(listing), steps: 0, tokens: 0 };
  while (progress.steps < MAX_STEPS && progress.tokens < MAX_TOKENS) {
    const reply = await chat({ messages: progress.messages, tools: AGENT_TOOLS, signal: AbortSignal.timeout(settings.timeoutMs) });
    progress.steps += 1;
    progress.tokens += reply.tokensIn + reply.tokensOut;
    const verdict = verdictIn(progress, reply);
    if (verdict) return verdict;
    runCalls(progress, reply);
    saveProgress(night, listing.id, progress);
  }
  return { decision: 'human', reason: `Агент не справился: шагов ${progress.steps}, токенов ${progress.tokens}.` };
}
