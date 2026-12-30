import { Module } from '@nestjs/common';
import { Checkout } from './checkout.ts';
import { CheckoutsController } from './checkouts.controller.ts';

@Module({
  controllers: [CheckoutsController],
  providers: [Checkout],
})
export class CheckoutsModule {}
