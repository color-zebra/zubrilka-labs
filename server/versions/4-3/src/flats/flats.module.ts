import { Module } from '@nestjs/common';
import { FlatsController } from './flats.controller.ts';

@Module({ controllers: [FlatsController] })
export class FlatsModule {}
