import { HOUR, LOGINS_PER_ADDRESS, TRIES_PER_LOGIN } from '../limits.ts';

/** Вход по почте и паролю. device — секрет из cookie браузера. known — с этого браузера человек уже входил. */
async run(email: string, password: string, address: string, device?: string): Promise<{ person: Person; known: boolean }> {
  const count = await this.counters.hit(`login:address:${address}`, HOUR).catch(() => 0);
  if (count > LOGINS_PER_ADDRESS) throw tooMany(HOUR);

  const person = await transaction((tx) => new PeopleTable(tx).byEmail(email));
  const known = !!person && await transaction((tx) => new DevicesTable(tx).knows(person.id, device));

  // У знакомого браузера счёт свой: чужие ошибки его не касаются.
  const key = known ? `login:device:${print(device!)}` : `login:email:${email.toLowerCase()}`;
  const tries = await this.counters.hit(key, HOUR).catch(() => 0);
  if (tries > TRIES_PER_LOGIN) throw tooMany(HOUR);

  const right = await fits(password, person?.password ?? NOBODY);
  if (!person || !right) throw new Refusal(401, 'Почта или пароль не подошли');
  await this.counters.forget(key, HOUR).catch(() => {});
  return { person, known };
}
