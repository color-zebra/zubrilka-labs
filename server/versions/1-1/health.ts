import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  /** Показатели сервера: /health */
  @Get()
  health() {
    return {
      uptime: Math.round(process.uptime()),
    };
  }
}
