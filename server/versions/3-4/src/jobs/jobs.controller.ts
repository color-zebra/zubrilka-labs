import { Controller, HttpCode, Param, ParseIntPipe, Post } from '@nestjs/common';
import { transaction } from '../db/index.ts';
import { JobsTable } from './jobs.table.ts';

/** Для дежурного: задания, которые исполнитель отложил на разбор. */
@Controller('jobs')
export class JobsController {
  /** Запустить отложенное задание заново. */
  @Post(':id/retry')
  @HttpCode(200)
  async retry(@Param('id', ParseIntPipe) id: number) {
    return { ok: await transaction((tx) => new JobsTable(tx).retry(id)) };
  }
}
