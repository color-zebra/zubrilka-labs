import { Controller, Get, HttpCode, Param, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { whoWorks } from '../company/index.ts';
import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { makeFile, orderFile } from './export-file.ts';

@Controller('exports')
export class ExportsController {
  /** «Выгрузить в таблицу». Файл делаем в фоне, поэтому сразу отвечаем только его номером. */
  @Post()
  @HttpCode(202)
  async order(@Req() request: Request) {
    const viewer = await whoWorks(request);
    const id = await transaction((tx) => orderFile(tx, viewer));
    setTimeout(() => transaction((tx) => makeFile(tx, id)).catch(console.error), 100);
    return { id };
  }

  /** Скачать готовый файл. Чужой — всё равно что нет. */
  @Get(':id')
  async take(
    @Req() request: Request,
    @Param('id') id: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const viewer = await whoWorks(request);
    const { rows } = await transaction((tx) =>
      tx.query('SELECT file FROM exports WHERE id = $1 AND staff_id = $2', [Number(id), viewer.id]));
    if (!rows[0]) throw new Refusal(404, 'Такого файла нет');
    if (rows[0].file === null) return { ready: false };
    response.type('text/csv');
    return rows[0].file;
  }
}
