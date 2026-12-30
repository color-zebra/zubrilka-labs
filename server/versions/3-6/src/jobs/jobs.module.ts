import { Module } from '@nestjs/common';
import { MailModule } from '../mail/index.ts';
import { RefundsModule } from '../refunds/index.ts';
import { StaysModule } from '../stays/index.ts';
import { Runner } from './runner.ts';

@Module({ imports: [RefundsModule, MailModule, StaysModule], providers: [Runner] })
export class JobsModule {}
