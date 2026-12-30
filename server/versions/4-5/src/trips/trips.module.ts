import { Module } from '@nestjs/common';
import { ExportsController } from './exports.controller.ts';
import { TripsController } from './trips.controller.ts';

@Module({ controllers: [TripsController, ExportsController] })
export class TripsModule {}
