import { CODES_PER_ADDRESS, CODES_PER_PHONE, HOUR } from '../limits.ts';

async run(input: string, address: string) {
  const byAddress = await this.counters.hit(`code:address:${address}`, HOUR);
  if (byAddress > CODES_PER_ADDRESS) throw tooMany(HOUR);

  const phone = toPhone(input);
  const byPhone = await this.counters.hit(`code:phone:${phone}`, HOUR);
  if (byPhone > CODES_PER_PHONE) throw tooMany(HOUR);

  const code = newCode();
  await transaction(async (tx) => {
    await new CodesTable(tx).insert(phone, code);
    await new SmsLog(tx).add(phone, priceOf(phone));
  });
  await this.sms.send(phone, `Ключ: ${code} — код, чтобы ВОЙТИ. Никому его не говорите.`);
}

// codes/address.ts
/** С какого адреса пришёл человек. Верим только последнему в списке: его дописал наш прокси. */
export function addressOf(request: Request): string {
  const line = String(request.headers['x-forwarded-for'] ?? request.socket.remoteAddress);
  return line.split(',').at(-1)!.trim();
}
