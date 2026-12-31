import { Module } from '@nestjs/common';
import { BankModule } from '../bank/index.ts';
import { Checkout } from './checkout.ts';
import { CheckoutsController } from './checkouts.controller.ts';

@Module({
  imports: [BankModule],
  controllers: [CheckoutsController],
  providers: [Checkout],
})
export class CheckoutsModule {}
