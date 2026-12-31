import { Module } from '@nestjs/common';
import { Locks } from './locks.ts';

@Module({ providers: [Locks], exports: [Locks] })
export class LocksModule {}
