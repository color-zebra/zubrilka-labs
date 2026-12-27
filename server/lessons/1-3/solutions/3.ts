import type { Response } from 'express';

import {
  Controller, Get, Query, Res, ServiceUnavailableException,
} from '@nestjs/common';

@Get()
async suggest(
  @Query('q') q: string,
  @Res({ passthrough: true }) res: Response,
) {
  const gone = new AbortController();
  res.on('close', () => gone.abort());
  try {
    const answer = await fetch(`${ADDRESSES}?q=${encodeURIComponent(q)}`, {
      signal: AbortSignal.any([gone.signal, AbortSignal.timeout(1000)]),
    });
    if (!answer.ok) throw new Error(`ответ ${answer.status}`);
    return await answer.json();
  } catch {
    throw new ServiceUnavailableException('Подсказка не работает');
  }
}
