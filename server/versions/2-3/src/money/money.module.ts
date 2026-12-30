import { Module } from '@nestjs/common';
import { HostBalance } from './host-balance.ts';

@Module({ providers: [HostBalance], exports: [HostBalance] })
export class MoneyModule {}
