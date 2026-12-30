import { Module } from '@nestjs/common';
import { ChangePassword } from './change-password.ts';
import { MeController } from './me.controller.ts';

@Module({ controllers: [MeController], providers: [ChangePassword] })
export class MeModule {}
