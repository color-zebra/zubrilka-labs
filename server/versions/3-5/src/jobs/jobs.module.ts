import { Module } from '@nestjs/common';
import { MailModule } from '../mail/index.ts';
import { Runner } from './runner.ts';

@Module({ imports: [MailModule], providers: [Runner] })
export class JobsModule {}
