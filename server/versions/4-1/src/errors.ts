import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';

/** Отказ, который увидит человек: код ответа и текст для экрана. */
export class Refusal extends Error {
  constructor(readonly status: number, title: string, readonly retryAfter?: number) {
    super(title);
  }
}

/** Слишком часто. seconds — через сколько приходить снова. */
export const tooMany = (seconds: number) =>
  new Refusal(429, 'Слишком часто. Попробуйте позже', seconds);

/** Коды сейчас не отправляем: кончились деньги или молчит счётчик. */
export const noCodes = () =>
  new Refusal(503, 'Код сейчас не отправить. Войдите по паролю');

@Catch(Refusal)
export class RefusalFilter implements ExceptionFilter {
  catch(error: Refusal, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (error.retryAfter) response.setHeader('Retry-After', error.retryAfter);
    response.status(error.status).json({ status: error.status, title: error.message });
  }
}
