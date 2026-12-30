import { Module } from '@nestjs/common';
import { MailModule } from '../mail/index.ts';
import { MessagesController } from './messages.controller.ts';

@Module({ imports: [MailModule], controllers: [MessagesController] })
export class MessagesModule {}
