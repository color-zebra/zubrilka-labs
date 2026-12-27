import type { Response } from 'express';
import {
  Controller, Get, Query, Res, ServiceUnavailableException,
} from '@nestjs/common';

const ADDRESSES = `${process.env.NEIGHBORS_URL}/addresses`;

/** Спрашивает у сервиса адресов, как адрес пишется правильно: «Роз, 5» → «г. Сочи, Роз, 5». */
export async function checkAddress(text: string) {
  const answer = await fetch(`${ADDRESSES}/check?q=${encodeURIComponent(text)}`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!answer.ok) throw new ServiceUnavailableException('Сервис адресов не отвечает');
  const { address } = await answer.json() as { address: string };
  return address;
}

@Controller('addresses')
export class AddressesController {
  /** Подсказка, пока человек печатает: /addresses?q=Роз */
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
}
