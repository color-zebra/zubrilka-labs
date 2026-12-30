/** sid и device — секреты из cookie браузера, в котором человек сейчас меняет пароль. */
async run(person: Person, old: string, fresh: string, sid: string, device: string | undefined) {
  if (!(await fits(old, person.password))) throw new Refusal(403, 'Прежний пароль не подошёл');
  const password = await hash(fresh);
  await transaction(async (tx) => {
    await new PeopleTable(tx).setPassword(person.id, password);
    await new SessionsTable(tx).closeOthers(person.id, sid);
    await new DevicesTable(tx).forgetOthers(person.id, device);
    await new FeedsTable(tx).closeAll(person.id);
  });
}

// sessions/sessions.table.ts
/** Закрывает все сессии человека, кроме этой. */
async closeOthers(personId: number, secret: string) {
  await this.tx.query(
    'DELETE FROM sessions WHERE person_id = $1 AND id <> $2',
    [personId, print(secret)],
  );
}

// devices/devices.table.ts
/** Забывает все браузеры человека, кроме этого. */
async forgetOthers(personId: number, secret = '') {
  await this.tx.query(
    'DELETE FROM devices WHERE person_id = $1 AND id <> $2',
    [personId, print(secret)],
  );
}

// feeds/feeds.table.ts
/** Закрывает все ссылки человека. Новую он возьмёт в кабинете. */
async closeAll(personId: number) {
  await this.tx.query('DELETE FROM feeds WHERE person_id = $1', [personId]);
}
