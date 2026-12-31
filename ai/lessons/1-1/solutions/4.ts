export async function answer(question: string): Promise<Answer> {
  try {
    return await askModel(question, AbortSignal.timeout(settings.timeoutMs));
  } catch (error) {
    if (error instanceof TooLong) return toHuman('Письмо слишком длинное для помощника. Его прочитает сотрудник.');
    console.error('Помощник не ответил:', error);
    return toHuman('Помощник сейчас не отвечает. Вопрос передан сотруднику.');
  }
}
