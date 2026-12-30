import { Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { Counters } from '../counters/index.ts';
import { transaction } from '../db/index.ts';
import { Refusal, tooMany } from '../errors.ts';
import { HOUR, TRIES_PER_CODE } from '../limits.ts';
import { Mail } from '../mail/index.ts';
import { PeopleTable, type Person } from '../people/index.ts';
import { LoginCodesTable } from './login-codes.table.ts';

/** Второй шаг входа: код из письма. */
@Injectable()
export class LoginByCode {
  constructor(
    private readonly counters: Counters,
    private readonly mail: Mail,
  ) {}

  async send(person: Person) {
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    await transaction((tx) => new LoginCodesTable(tx).insert(person.id, code));
    await this.mail.send(person.email, 'Вход с нового устройства',
      `Ключ: ${code} — код, чтобы ВОЙТИ с нового устройства. Это не вы? Смените пароль.`);
  }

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
}
