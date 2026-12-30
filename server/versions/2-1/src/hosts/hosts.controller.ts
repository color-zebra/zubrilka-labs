import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { HostBalance } from '../money/index.ts';

@Controller('hosts')
export class HostsController {
  constructor(private readonly balance: HostBalance) {}

  /** Выписка хозяина: /hosts/2/statement */
  @Get(':id/statement')
  async statement(@Param('id', ParseIntPipe) id: number) {
    return this.balance.statement(id);
  }
}
