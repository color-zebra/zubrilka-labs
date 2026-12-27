import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { pool } from './database.ts';

const delay = monitorEventLoopDelay({ resolution: 10 });
delay.enable();

@Controller('health')
export class HealthController {
  /** Показатели сервера: /health */
  @Get()
  health() {
    const loopMs = Math.round(delay.max / 1e6);
    delay.reset();
    const { heapUsed, rss } = process.memoryUsage();
    return {
      uptime: Math.round(process.uptime()),
      loopMs,
      heapMb: Math.round(heapUsed / 1e6),
      rssMb: Math.round(rss / 1e6),
      dbWaiting: pool.waitingCount,
    };
  }
}

/** Готов ли сервер принимать новых людей. */
export const readiness = { stopping: false };

@Controller('ready')
export class ReadyController {
  /** Балансировщик спрашивает раз в полсекунды. Услышал 503 — новых людей сюда не шлёт. */
  @Get()
  ready() {
    if (readiness.stopping) throw new ServiceUnavailableException('Останавливаюсь');
    return { ready: true };
  }
}
