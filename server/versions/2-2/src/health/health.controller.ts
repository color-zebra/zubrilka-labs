import { Controller, Get } from '@nestjs/common';
import pg from 'pg';

@Controller('health')
export class HealthController {
  @Get()
  async health() {
    const client = new pg.Client({ user: 'klyuch_owner' });
    await client.connect();
    await client.query('SELECT 1');
    await client.end();
    return { ok: true };
  }
}
