import { Controller, Get } from '@nestjs/common';
import { current } from '../context.ts';
import { transaction } from '../db/index.ts';
import { MoneyTable } from '../money/money.table.ts';

/** Отчёт для бухгалтерии. Его автор в отпуске до января, а бухгалтерия сверяет по нему год. */
@Controller('reports')
export class ReportsController {
  /** Сколько начислено хозяевам: /reports/hosts */
  @Get('hosts')
  hosts() {
    return transaction((tx) =>
      new MoneyTable(tx, current().tenant.id).allHosts());
  }
}
