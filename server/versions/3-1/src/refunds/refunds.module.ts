import { Module } from '@nestjs/common';
import { BankModule } from '../bank/index.ts';
import { ReturnDeposit } from './return-deposit.ts';

@Module({
  imports: [BankModule],
  providers: [ReturnDeposit],
  exports: [ReturnDeposit],
})
export class RefundsModule {}
