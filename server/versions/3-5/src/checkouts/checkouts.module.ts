import { Module } from '@nestjs/common';
import { QueueModule } from '../queue/index.ts';
import { Checkout } from './checkout.ts';
import { CheckoutsController } from './checkouts.controller.ts';
import { Release } from './release.ts';

@Module({
  imports: [QueueModule],
  controllers: [CheckoutsController],
  providers: [Checkout, Release],
})
export class CheckoutsModule {}
