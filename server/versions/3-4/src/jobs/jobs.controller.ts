import { Controller, HttpCode, Param, ParseIntPipe, Post } from '@nestjs/common';

/** Для дежурного: задания, которые исполнитель отложил на разбор. */
@Controller('jobs')
export class JobsController {
  /** Запустить отложенное задание заново. */
  @Post(':id/retry')
  @HttpCode(200)
  async retry(@Param('id', ParseIntPipe) id: number) {
    return { ok: false };
  }
}
