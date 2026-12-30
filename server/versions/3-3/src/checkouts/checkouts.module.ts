import { Module } from '@nestjs/common';
import { Checkout } from './checkout.ts';
import { CheckoutsController } from './checkouts.controller.ts';
import { Release } from './release.ts';

@Module({
  controllers: [CheckoutsController],
  providers: [Checkout, Release],
})
export class CheckoutsModule {}
