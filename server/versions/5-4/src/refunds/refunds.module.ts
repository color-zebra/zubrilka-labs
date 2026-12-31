import { Module } from '@nestjs/common';
import { RefundsController } from './refunds.controller.ts';

@Module({ controllers: [RefundsController] })
export class RefundsModule {}
