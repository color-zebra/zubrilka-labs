import { Module } from '@nestjs/common';
import { Counters } from './counters.ts';
import { redis, REDIS } from './redis.ts';

@Module({
  providers: [Counters, { provide: REDIS, useFactory: redis }],
  exports: [Counters],
})
export class CountersModule {}
