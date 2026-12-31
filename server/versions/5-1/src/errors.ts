import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';

/** Отказ, который увидит тот, кто пришёл: код ответа и текст. */
export class Refusal extends Error {
  constructor(readonly status: number, title: string) {
    super(title);
  }
}

@Catch(Refusal)
export class RefusalFilter implements ExceptionFilter {
  catch(error: Refusal, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    response.status(error.status).json({ status: error.status, title: error.message });
  }
}
