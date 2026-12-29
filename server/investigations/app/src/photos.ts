import { Controller, Get, NotFoundException, Param, ParseIntPipe, Res } from '@nestjs/common';
import type { Response } from 'express';
import { open, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { pool } from './database.ts';
import { begin, step } from './trace.ts';

@Controller('photos')
export class PhotosController {
  /** Фотография квартиры: /photos/163421 */
  @Get(':id')
  async photo(@Param('id', ParseIntPipe) id: number, @Res() res: Response) {
    const { rows: [photo] } = await pool.query('SELECT file FROM photos WHERE id = $1', [id]);
    if (!photo) throw new NotFoundException('Фотографии нет');
    const path = `/photos/${photo.file}`;
    const { size } = await step('file stat', () => stat(path));
    const file = await step('file open', () => open(path));
    res.type(photo.file.split('.')[1]).setHeader('content-length', size);
    // Размер известен, поэтому читаем ровно его: лишнего чтения, чтобы узнать про конец файла, нет.
    const stream = file.createReadStream({ start: 0, end: size - 1 });
    const endRead = begin('file read');
    stream.once('end', () => {
      endRead();
      res.once('finish', begin(`send ${Math.round(size / 1000)} KB`));
    });
    await pipeline(stream, res);
  }
}
