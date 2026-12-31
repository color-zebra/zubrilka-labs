import { Module } from '@nestjs/common';
import { FeedsController } from './feeds.controller.ts';

@Module({ controllers: [FeedsController] })
export class FeedsModule {}
