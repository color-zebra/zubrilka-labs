import { Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { Counters } from '../counters/index.ts';
import { transaction } from '../db/index.ts';
import { noCodes, tooMany } from '../errors.ts';
import { CODES_PER_ADDRESS, CODES_PER_PHONE, HOUR } from '../limits.ts';
import { priceOf, Sms, SmsLog, toPhone } from '../sms/index.ts';
import { CodesTable } from './codes.table.ts';

const newCode = () => String(randomInt(1_000_000)).padStart(6, '0');

/** Счётчик молчит — кода не будет: за этой дверью деньги. */
const refuse = () => {
  throw noCodes();
};

@Injectable()
export class SendCode {
  constructor(
    private readonly counters: Counters,
    private readonly sms: Sms,
  ) {}

  /** input — номер, как его написал человек. address — откуда он пришёл. */
  async run(input: string, address: string) {
    const byAddress = await this.counters.hit(`code:address:${address}`, HOUR).catch(refuse);
    if (byAddress > CODES_PER_ADDRESS) throw tooMany(HOUR);

    const phone = toPhone(input);
    const byPhone = await this.counters.hit(`code:phone:${phone}`, HOUR).catch(refuse);
    if (byPhone > CODES_PER_PHONE) throw tooMany(HOUR);

    const code = newCode();
    await transaction(async (tx) => {
      if (!(await new SmsLog(tx).spend(phone, priceOf(phone)))) throw noCodes();
      await new CodesTable(tx).insert(phone, code);
    });
    await this.sms.send(phone, `Ключ: ${code} — код, чтобы ВОЙТИ. Никому его не говорите.`);
  }
}
