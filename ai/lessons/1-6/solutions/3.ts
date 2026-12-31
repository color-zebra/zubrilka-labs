/** Отвечает жильцу. Уже отвечали — берёт готовый ответ. */
export async function answerOnce(question: string, user: User): Promise<Answer> {
  const key = JSON.stringify([question, user.id, rulesVersion()]);
  const saved = cache.get(key);
  if (saved) return saved;
  const fresh = await answer(question, user);
  if (!fresh.human) cache.set(key, fresh);
  return fresh;
}
