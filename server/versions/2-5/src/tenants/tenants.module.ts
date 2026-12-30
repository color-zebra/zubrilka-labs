import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { AboutController } from './about.controller.ts';
import { enter } from './enter.ts';

@Module({ controllers: [AboutController] })
export class TenantsModule implements NestModule {
  /** Через enter проходят все запросы, кроме /health: его присылает не гость, а наблюдение за сервером. */
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(enter).exclude('health').forRoutes('{*path}');
  }
}
