import { Body, Controller, ForbiddenException, HttpCode, NotFoundException, Param, ParseIntPipe, Patch, UseGuards } from '@nestjs/common';
import { query } from '../db/db.ts';
import { log } from '../log.ts';
import { Me, type Person, StaffOnly } from './people.ts';

/** Страница ролей: администратор компании раздаёт роли своим. */
@Controller('company/people')
@UseGuards(StaffOnly)
export class RolesController {
  @Patch(':id/role')
  @HttpCode(204)
  async setRole(@Me() me: Person, @Param('id', ParseIntPipe) id: number, @Body() body: { role: string }) {
    if (me.role !== 'admin') throw new ForbiddenException('not an admin');
    const [person] = await query('SELECT role FROM people WHERE id = $1 AND company_id = $2', [id, me.companyId]);
    if (!person) throw new NotFoundException('Нет такого сотрудника');
    await query('UPDATE people SET role = $2 WHERE id = $1', [id, body.role]);
    log('INFO', 'roles', `company=${me.companyId} person=${id} ${person.role} -> ${body.role} by=${me.id}`);
  }
}
