import { Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { Counters } from '../counters/index.ts';
import { transaction } from '../db/index.ts';
import { priceOf, Sms, SmsLog, toPhone } from '../sms/index.ts';
import { CodesTable } from './codes.table.ts';

const newCode = () => String(randomInt(1_000_000)).padStart(6, '0');

@Injectable()
export class SendCode {
  constructor(
    private readonly counters: Counters,
    private readonly sms: Sms,
  ) {}

  /** input — номер, как его написал человек. address — откуда он пришёл. */
  async run(input: string, address: string) {
    const code = newCode();
    await transaction(async (tx) => {
      await new CodesTable(tx).insert(toPhone(input), code);
      await new SmsLog(tx).add(toPhone(input), priceOf(input));
    });
    await this.sms.send(input, `Ключ: ${code} — код, чтобы ВОЙТИ. Никому его не говорите.`);
  }
}
