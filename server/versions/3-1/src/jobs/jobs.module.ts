import { Module } from '@nestjs/common';
import { RefundsModule } from '../refunds/index.ts';
import { Runner } from './runner.ts';

@Module({ imports: [RefundsModule], providers: [Runner] })
export class JobsModule {}
