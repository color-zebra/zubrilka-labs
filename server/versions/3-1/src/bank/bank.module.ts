import { Module } from '@nestjs/common';
import { Bank } from './bank.ts';

@Module({ providers: [Bank], exports: [Bank] })
export class BankModule {}
