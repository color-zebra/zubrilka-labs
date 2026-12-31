import { Injectable } from '@nestjs/common';
import { transaction } from '../db/index.ts';
import { DevicesTable } from '../devices/index.ts';
import { Refusal } from '../errors.ts';
import { FeedsTable } from '../feeds/index.ts';
import { fits, hash } from '../login/passwords.ts';
import { PeopleTable, type Person } from '../people/index.ts';
import { SessionsTable } from '../sessions/index.ts';

@Injectable()
export class ChangePassword {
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
}
