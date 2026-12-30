/** «Войти»: { email, password }. */
@Post()
@HttpCode(200)
async run(
  @Body() body: { email: string; password: string },
  @Req() request: Request,
  @Res({ passthrough: true }) response: Response,
) {
  const { person, known } = await this.login.run(
    body.email, body.password, addressOf(request), cookie(request, 'device'),
  );
  if (known) return letIn(person, response, known);
  await this.byCode.send(person);
  response.status(202);
  return { next: 'code' };
}

// login/login-by-code.ts
/** Ошибки считаем на человека, а не на код: новый код счёт не обнуляет. */
async check(email: string, code: string): Promise<Person> {
  const person = await transaction((tx) => new PeopleTable(tx).byEmail(email));
  if (!person) throw new Refusal(401, 'Код не подошёл');

  const tries = await this.counters.hit(`login:code:${person.id}`, HOUR).catch(() => 0);
  if (tries > TRIES_PER_CODE) throw tooMany(HOUR);

  const found = await transaction((tx) => new LoginCodesTable(tx).addTry(person.id));
  if (!found || found.tries > TRIES_PER_CODE || found.code !== code) {
    throw new Refusal(401, 'Код не подошёл');
  }
  await transaction((tx) => new LoginCodesTable(tx).delete(person.id));
  await this.counters.forget(`login:code:${person.id}`, HOUR).catch(() => {});
  await this.counters.forget(`login:email:${person.email}`, HOUR).catch(() => {});
  return person;
}

// login/login.ts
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
  // С незнакомого браузера верный пароль — ещё не вход, и счёт остаётся.
  if (known) await this.counters.forget(key, HOUR).catch(() => {});
  return { person, known };
}
