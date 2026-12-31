import { Module } from '@nestjs/common';
import { RefundsModule } from '../refunds/index.ts';
import { RefundsQueue } from './refunds.queue.ts';
import { RefundsWorker } from './refunds.worker.ts';
import { Relay } from './relay.ts';

@Module({
  imports: [RefundsModule],
  providers: [RefundsQueue, RefundsWorker, Relay],
  exports: [RefundsQueue, RefundsWorker, Relay],
})
export class QueueModule {}
