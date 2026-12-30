import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';

/** Отказ по правилу: сервер работает верно, просто так нельзя. Код — для программы, текст — для человека. */
export class RuleError extends Error {
  constructor(readonly code: string, title: string) {
    super(title);
  }
}

@Catch(RuleError)
export class RuleErrorFilter implements ExceptionFilter {
  catch(error: RuleError, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    response.status(409).json({
      status: 409, code: error.code, title: error.message,
    });
  }
}
