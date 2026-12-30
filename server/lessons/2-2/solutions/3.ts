/** Задание 3. Библиотека pg — только для папки db и файлов *.table.ts. */
export const database = {
  name: 'к базе — только через db и таблицы',
  severity: 'error',
  from: { pathNot: ['^src/db/', '\\.table\\.ts$'] },
  to: { path: 'node_modules/pg/' },
};

// health/health.controller.ts — файл целиком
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
