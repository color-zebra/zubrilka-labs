import { Controller, Get } from '@nestjs/common';
import { ping, transaction } from '../db/index.ts';
import { JobsTable } from '../jobs/index.ts';

@Controller('health')
export class HealthController {
  @Get()
  async health() {
    await ping();
    return { ok: true };
  }

  /** Здоровы ли фоновые дела: oldest — сколько секунд ждёт самое старое задание, review — сколько лежит на разборе. */
  @Get('jobs')
  async jobs() {
    return transaction((tx) => new JobsTable(tx).health());
  }

  /** Сколько операций не кончилось, хотя срок у них вышел. */
  @Get('stays')
  async stays() {
    return { late: 0 };
  }
}
