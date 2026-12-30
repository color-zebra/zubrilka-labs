import { COUNTER_LIMIT } from '../limits.ts';

/** Redis один на все копии сервера. Не ответил за COUNTER_LIMIT миллисекунд — команда кончается ошибкой. */
export const redis = () => {
  const client = new Redis(process.env.REDIS_URL!, {
    maxRetriesPerRequest: null,
    retryStrategy: () => 200,
    commandTimeout: COUNTER_LIMIT,
  });
  // Без этой строки пакет писал бы в журнал о каждой попытке.
  client.on('error', () => {});
  return client;
};

// codes/send-code.ts
/** Счётчик молчит — кода не будет: за этой дверью деньги. */
const refuse = () => {
  throw noCodes();
};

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

// login/login.ts
/** Вход по почте и паролю. Счётчик молчит — пускаем: за этой дверью люди, а пароль мы всё равно спросим. */
async run(email: string, password: string, address: string): Promise<Person> {
  const count = await this.counters.hit(`login:address:${address}`, HOUR).catch(() => 0);
  if (count > LOGINS_PER_ADDRESS) throw tooMany(HOUR);

  const person = await transaction((tx) => new PeopleTable(tx).byEmail(email));
  const right = await fits(password, person?.password ?? NOBODY);
  if (!person || !right) throw new Refusal(401, 'Почта или пароль не подошли');
  return person;
}
