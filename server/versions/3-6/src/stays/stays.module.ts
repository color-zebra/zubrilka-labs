import { Module } from '@nestjs/common';
import { BankModule } from '../bank/index.ts';
import { LocksModule } from '../locks/index.ts';
import { Leader } from './leader.ts';
import { StaysController } from './stays.controller.ts';

@Module({
  imports: [BankModule, LocksModule],
  controllers: [StaysController],
  providers: [Leader],
  exports: [Leader],
})
export class StaysModule {}
