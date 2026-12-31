import { Injectable } from '@nestjs/common';
import { Counters } from '../counters/index.ts';
import { transaction } from '../db/index.ts';
import { Refusal, tooMany } from '../errors.ts';
import { HOUR, LOGINS_PER_ADDRESS } from '../limits.ts';
import { PeopleTable, type Person } from '../people/index.ts';
import { fits, NOBODY } from './passwords.ts';

@Injectable()
export class Login {
  constructor(private readonly counters: Counters) {}

  /** Вход по почте и паролю. */
  async run(email: string, password: string, address: string): Promise<Person> {
    const count = await this.counters.hit(`login:address:${address}`, HOUR);
    if (count > LOGINS_PER_ADDRESS) throw tooMany(HOUR);

    const person = await transaction((tx) => new PeopleTable(tx).byEmail(email));
    const right = await fits(password, person?.password ?? NOBODY);
    if (!person || !right) throw new Refusal(401, 'Почта или пароль не подошли');
    return person;
  }
}
