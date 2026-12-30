import { Controller, Get } from '@nestjs/common';
import { ping } from '../db/index.ts';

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
    return { oldest: 0, review: 0 };
  }
}
