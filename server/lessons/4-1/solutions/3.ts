import { alone, type Tx } from '../db/index.ts';
import { RUBLES_PER_DAY } from '../limits.ts';

/** Записывает трату, если за последние 24 часа на неё ещё есть деньги. */
async spend(phone: string, rubles: number): Promise<boolean> {
  await alone(this.tx, 'sms');
  const { rows } = await this.tx.query(
    `SELECT coalesce(sum(rubles), 0)::integer AS spent FROM sms_log
     WHERE sent_at > now() - interval '24 hours'`,
  );
  if (rows[0].spent + rubles > RUBLES_PER_DAY) return false;
  await this.add(phone, rubles);
  return true;
}

// codes/send-code.ts
import { noCodes, tooMany } from '../errors.ts';

async run(input: string, address: string) {
  const byAddress = await this.counters.hit(`code:address:${address}`, HOUR);
  if (byAddress > CODES_PER_ADDRESS) throw tooMany(HOUR);

  const phone = toPhone(input);
  const byPhone = await this.counters.hit(`code:phone:${phone}`, HOUR);
  if (byPhone > CODES_PER_PHONE) throw tooMany(HOUR);

  const code = newCode();
  await transaction(async (tx) => {
    if (!(await new SmsLog(tx).spend(phone, priceOf(phone)))) throw noCodes();
    await new CodesTable(tx).insert(phone, code);
  });
  await this.sms.send(phone, `Ключ: ${code} — код, чтобы ВОЙТИ. Никому его не говорите.`);
}
