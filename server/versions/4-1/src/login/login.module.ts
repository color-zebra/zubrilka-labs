import { Module } from '@nestjs/common';
import { CountersModule } from '../counters/index.ts';
import { Login } from './login.ts';
import { LoginController } from './login.controller.ts';

@Module({
  imports: [CountersModule],
  controllers: [LoginController],
  providers: [Login],
})
export class LoginModule {}
