import {
  Controller, Get, NotFoundException, Param, ParseIntPipe, PayloadTooLargeException, Put, Req, Res,
} from '@nestjs/common';
import { open, rename, rm, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

@Get(':id')
async photo(@Param('id', ParseIntPipe) id: number, @Res() res: Response) {
  const file = await open(fileOf(id)).catch(() => null);
  if (!file) throw new NotFoundException('Фотографии нет');
  res.type('image/jpeg');
  await pipeline(file.createReadStream(), res);
}
