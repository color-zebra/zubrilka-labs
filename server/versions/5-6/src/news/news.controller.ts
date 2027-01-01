import { Body, Controller, Get, Header, HttpCode, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { transaction } from '../db/index.ts';
import { startNews } from './start-news.ts';
import { showUnsubscribe, unsubscribe } from './unsubscribe.ts';

@Controller()
export class NewsController {
  /** Злата запускает рассылку: { subject, text }. */
  @Post('news')
  start(@Body() news: { subject: string; text: string }) {
    return startNews(news);
  }

  /** Ссылку из письма открыли: в браузере или программой, которая проверяет письма. */
  @Get('u/:token')
  @Header('content-type', 'text/html; charset=utf-8')
  show(@Req() request: Request, @Param('token') token: string) {
    return transaction((tx) => showUnsubscribe(tx, token, request));
  }

  /** Нажали кнопку: на странице или прямо в почтовой программе. */
  @Post('u/:token')
  @HttpCode(200)
  @Header('content-type', 'text/html; charset=utf-8')
  press(@Req() request: Request, @Param('token') token: string) {
    return transaction((tx) => unsubscribe(tx, token, request));
  }
}
