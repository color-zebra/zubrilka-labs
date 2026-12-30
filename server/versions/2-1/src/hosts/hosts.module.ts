import { Module } from '@nestjs/common';
import { MoneyModule } from '../money/index.ts';
import { HostsController } from './hosts.controller.ts';

@Module({ imports: [MoneyModule], controllers: [HostsController] })
export class HostsModule {}
