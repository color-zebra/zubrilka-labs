import { Module } from '@nestjs/common';
import { CountersModule } from '../counters/index.ts';
import { MailModule } from '../mail/index.ts';
import { LoginByCode } from './login-by-code.ts';
import { Login } from './login.ts';
import { LoginController } from './login.controller.ts';

@Module({
  imports: [CountersModule, MailModule],
  controllers: [LoginController],
  providers: [Login, LoginByCode],
})
export class LoginModule {}
