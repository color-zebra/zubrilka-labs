import { Controller, Get, Param, ParseIntPipe, Put, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { writeFile } from 'node:fs/promises';

/** Фотография не бывает больше 20 МБ. */
export const PHOTO_LIMIT = 20 * 1024 * 1024;

const fileOf = (id: number) => `/photos/${id}.jpg`;
/** Имя для файла, который ещё не дописан: у каждой загрузки своё. */
const partOf = (id: number) => `/photos/${id}-${randomUUID()}.part`;

@Controller('photos')
export class PhotosController {
  /** Фотография квартиры: /photos/1 */
  @Get(':id')
  photo(@Param('id', ParseIntPipe) id: number, @Res() res: Response) {
    res.type('image/jpeg');
    createReadStream(fileOf(id)).pipe(res);
  }

  /** Хозяин загружает фотографию: тело запроса — сам файл. */
  @Put(':id')
  async upload(@Param('id', ParseIntPipe) id: number, @Req() req: Request) {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    await writeFile(fileOf(id), Buffer.concat(chunks));
    return { id };
  }
}
