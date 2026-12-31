import { Controller, Get } from '@nestjs/common';
import { ping } from '../db/index.ts';

@Controller('health')
export class HealthController {
  @Get()
  async health() {
    await ping();
    return { ok: true };
  }
}
