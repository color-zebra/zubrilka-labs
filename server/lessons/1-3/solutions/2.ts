@Get()
async suggest(@Query('q') q: string) {
  try {
    const answer = await fetch(`${ADDRESSES}?q=${encodeURIComponent(q)}`, {
      signal: AbortSignal.timeout(1000),
    });
    if (!answer.ok) throw new Error(`ответ ${answer.status}`);
    return await answer.json();
  } catch {
    throw new ServiceUnavailableException('Подсказка не работает');
  }
}
