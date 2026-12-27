import { monitorEventLoopDelay } from 'node:perf_hooks';

const delay = monitorEventLoopDelay({ resolution: 10 });
delay.enable();

@Get()
health() {
  const loopMs = Math.round(delay.max / 1e6);
  delay.reset();
  return {
    uptime: Math.round(process.uptime()),
    loopMs,
  };
}
