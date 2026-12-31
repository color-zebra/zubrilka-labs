import { Body, Controller, Get, Headers, HttpCode, NotFoundException, Param, Patch, Query, UnauthorizedException } from '@nestjs/common';
import { stamp } from '../clock.ts';
import { current } from '../context.ts';
import { query } from '../db/db.ts';

interface Operation {
  op: string;
  path: string;
  value?: any;
}

/** Адреса для каталога компании. Чей это каталог, говорит ключ, а не тело запроса. */
@Controller('scim/v2')
export class ScimController {
  @Get('Users')
  async findUsers(@Headers('authorization') key: string, @Query('filter') filter: string) {
    const company = await companyOf(key);
    const email = /^userName eq "([^"]+)"$/.exec(filter)?.[1];
    const rows = await query('SELECT scim_id AS id, email AS "userName", active FROM people WHERE company_id = $1 AND email = $2', [company, email]);
    return { totalResults: rows.length, Resources: rows };
  }

  @Patch('Users/:id')
  @HttpCode(204)
  async patchUser(@Headers('authorization') key: string, @Param('id') id: string, @Body() body: { Operations: Operation[] }) {
    const company = await companyOf(key);
    for (const { path, value } of body.Operations) {
      if (path === 'active') await query('UPDATE people SET active = $3 WHERE company_id = $1 AND scim_id = $2', [company, id, value]);
      if (path === 'userName') await query('UPDATE people SET email = $3 WHERE company_id = $1 AND scim_id = $2', [company, id, value]);
    }
  }

  @Get('Groups/:id')
  async group(@Headers('authorization') key: string, @Param('id') id: string) {
    const [group] = await query('SELECT scim_id AS id, title AS "displayName" FROM departments WHERE company_id = $1 AND scim_id = $2', [await companyOf(key), id]);
    if (!group) throw new NotFoundException();
    return group;
  }

  /** Отдел у каталога — группа, а люди в нём — её members. */
  @Patch('Groups/:id')
  @HttpCode(204)
  async patchGroup(@Headers('authorization') key: string, @Param('id') id: string, @Body() body: { Operations: Operation[] }) {
    const [group] = await query('SELECT id FROM departments WHERE company_id = $1 AND scim_id = $2', [await companyOf(key), id]);
    if (!group) throw new NotFoundException();
    for (const { op, path, value } of body.Operations) {
      // У группы есть и другие свойства, например название. Нам нужны только люди.
      if (path !== 'members') continue;
      const people = value.map((member: { value: string }) => member.value);
      if (op.toLowerCase() === 'add') {
        await query(
          `INSERT INTO people_departments (person_id, department_id, added_at) SELECT id, $1, $3 FROM people WHERE scim_id = ANY($2)
           ON CONFLICT DO NOTHING`,
          [group.id, people, stamp()],
        );
      }
      if (op.toLowerCase() === 'remove') {
        await query('DELETE FROM people_departments WHERE department_id = $1 AND person_id IN (SELECT id FROM people WHERE scim_id = ANY($2))', [group.id, people]);
      }
    }
  }
}

async function companyOf(header = '') {
  const [company] = await query('SELECT id FROM companies WHERE catalog_key = $1', [header.replace('Bearer ', '')]);
  if (!company) throw new UnauthorizedException();
  current()!.who = 'catalog';
  return company.id;
}
