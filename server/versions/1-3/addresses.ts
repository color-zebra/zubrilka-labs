import { Controller, Get, Query, ServiceUnavailableException } from '@nestjs/common';

const ADDRESSES = `${process.env.NEIGHBORS_URL}/addresses`;

/** Спрашивает у сервиса адресов, как адрес пишется правильно: «Роз, 5» → «г. Сочи, Роз, 5». */
export async function checkAddress(text: string) {
  const answer = await fetch(`${ADDRESSES}/check?q=${encodeURIComponent(text)}`);
  if (!answer.ok) throw new ServiceUnavailableException('Сервис адресов не отвечает');
  const { address } = await answer.json() as { address: string };
  return address;
}

@Controller('addresses')
export class AddressesController {
  /** Подсказка, пока человек печатает: /addresses?q=Роз */
  @Get()
  async suggest(@Query('q') q: string) {
    const answer = await fetch(`${ADDRESSES}?q=${encodeURIComponent(q)}`);
    return await answer.json();
  }
}
