import { Module } from '@nestjs/common';
import { MailClient } from './mail-client.ts';
import { Worker } from './worker.ts';

@Module({ providers: [MailClient, Worker] })
export class JobsModule {}
