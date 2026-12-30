import { Injectable } from '@nestjs/common';
import { Counters } from '../counters/index.ts';
import { transaction } from '../db/index.ts';
import { DevicesTable } from '../devices/index.ts';
import { Refusal, tooMany } from '../errors.ts';
import { HOUR, LOGINS_PER_ADDRESS } from '../limits.ts';
import { PeopleTable, type Person } from '../people/index.ts';
import { print } from '../secrets.ts';
import { fits, NOBODY } from './passwords.ts';

@Injectable()
export class Login {
  constructor(private readonly counters: Counters) {}

  /** Вход по почте и паролю. device — секрет из cookie браузера. known — с этого браузера человек уже входил. */
  async run(email: string, password: string, address: string, device?: string): Promise<{ person: Person; known: boolean }> {
    const count = await this.counters.hit(`login:address:${address}`, HOUR).catch(() => 0);
    if (count > LOGINS_PER_ADDRESS) throw tooMany(HOUR);

    const person = await transaction((tx) => new PeopleTable(tx).byEmail(email));
    const known = !!person && await transaction((tx) => new DevicesTable(tx).knows(person.id, device));

    const right = await fits(password, person?.password ?? NOBODY);
    if (!person || !right) throw new Refusal(401, 'Почта или пароль не подошли');
    return { person, known };
  }
}
