import { type CanActivate, createParamDecorator, type ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { now } from '../clock.ts';
import { current } from '../context.ts';
import { query } from '../db/db.ts';
import { findSession } from '../login/sessions.ts';

export interface Person {
  id: number;
  companyId: number;
  role: string;
  /** Порог согласования компании; null — порога нет. */
  limit: number | null;
  departments: number[];
  deputyFor: number[];
}

/** Человек со свежими правами: отделы и замещения читаются из базы каждый раз. */
export async function findPerson(id: number): Promise<Person | undefined> {
  const [person] = await query(
    `SELECT p.id, p.company_id AS "companyId", p.role, c.approve_limit AS "limit",
            ARRAY(SELECT department_id FROM people_departments WHERE person_id = p.id) AS departments,
            ARRAY(SELECT department_id FROM deputies WHERE person_id = p.id AND $2::date BETWEEN since AND until) AS "deputyFor"
     FROM people AS p JOIN companies AS c ON c.id = p.company_id WHERE p.id = $1 AND p.active`,
    [id, now()],
  );
  return person;
}

/** Пускает только вошедших сотрудников компаний и запоминает, кто это. */
@Injectable()
export class StaffOnly implements CanActivate {
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    const session = await findSession(request.headers.cookie?.slice('session='.length));
    const person = session?.kind === 'staff' ? await findPerson(session.person) : undefined;
    if (!person) throw new UnauthorizedException('Войдите');
    current()!.who = `person=${person.id}`;
    request.person = person;
    return true;
  }
}

export const Me = createParamDecorator((_: unknown, context: ExecutionContext): Person => context.switchToHttp().getRequest().person);
